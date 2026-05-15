require("dotenv").config();

const express = require("express");
const multer = require("multer");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const session = require("express-session");

const pool = require("./db");

const app = express();

const JWT_SECRET =
  process.env.JWT_SECRET || "change_this_secret_in_production";

const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || "YOUR_GOOGLE_CLIENT_ID";

const GOOGLE_CLIENT_SECRET =
  process.env.GOOGLE_CLIENT_SECRET || "YOUR_GOOGLE_CLIENT_SECRET";

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";

const INACTIVITY_LIMIT_MS = 25 * 60 * 1000;

app.set("trust proxy", true);

app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);

app.use(express.json());

app.use(
  session({
    secret: JWT_SECRET,
    resave: false,
    saveUninitialized: false,
  })
);

app.use(passport.initialize());
app.use(passport.session());

function getClientIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket?.remoteAddress ||
    req.ip
  );
}

function makeToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

async function saveTokenToDB(userId, token, deviceId) {
  await pool.query(
    `UPDATE users_data.users
     SET jwt_token     = $1,
         device_id     = $2,
         last_activity = NOW()
     WHERE id = $3`,
    [token, deviceId, userId]
  );
}

async function clearTokenInDB(userId) {
  await pool.query(
    `UPDATE users_data.users
     SET jwt_token     = NULL,
         device_id     = NULL,
         last_activity = NULL
     WHERE id = $1`,
    [userId]
  );
}

async function requireAuth(req, res, next) {
  const queryToken = req.query.token;
  const header = req.headers.authorization;

  const raw =
    queryToken ||
    (header?.startsWith("Bearer ") ? header.slice(7) : null);

  if (!raw) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  let payload;
  try {
    payload = jwt.verify(raw, JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  let dbUser;
  try {
    const result = await pool.query(
      `SELECT jwt_token, device_id, last_activity
       FROM users_data.users
       WHERE id = $1`,
      [payload.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: "User not found" });
    }

    dbUser = result.rows[0];
  } catch {
    return res.status(500).json({ message: "Auth check failed" });
  }

  if (dbUser.jwt_token !== raw) {
    return res.status(401).json({
      message: "Session expired. You logged in from another device.",
      code: "SESSION_CONFLICT",
    });
  }

  if (dbUser.last_activity) {
    const lastActive = new Date(dbUser.last_activity).getTime();
    if (Date.now() - lastActive > INACTIVITY_LIMIT_MS) {
      await clearTokenInDB(payload.id).catch(() => {});
      return res.status(401).json({
        message: "Session expired due to inactivity.",
        code: "INACTIVITY_TIMEOUT",
      });
    }
  }

  req.user = payload;
  req.deviceId = dbUser.device_id;
  next();
}

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

passport.use(
  new GoogleStrategy(
    {
      clientID: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      callbackURL: "/auth/google/callback",
    },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email = profile.emails[0].value;
        const googleId = profile.id;
        const username = profile.displayName;

        let result = await pool.query(
          "SELECT * FROM users_data.users WHERE email = $1",
          [email]
        );

        let user;

        if (result.rows.length > 0) {
          await pool.query(
            "UPDATE users_data.users SET google_id=$1 WHERE email=$2",
            [googleId, email]
          );
          user = result.rows[0];
        } else {
          const ins = await pool.query(
            `INSERT INTO users_data.users (username, email, google_id)
             VALUES ($1,$2,$3)
             RETURNING *`,
            [username, email, googleId]
          );
          user = ins.rows[0];
        }

        done(null, user);
      } catch (err) {
        done(err);
      }
    }
  )
);

app.post("/auth/register", async (req, res) => {
  try {
    const { username, email, password, deviceId } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const exists = await pool.query(
      "SELECT id FROM users_data.users WHERE email=$1",
      [email]
    );

    if (exists.rows.length > 0) {
      return res.status(409).json({ message: "Email already registered" });
    }

    const hashed = await bcrypt.hash(password, 12);

    const { rows } = await pool.query(
      `INSERT INTO users_data.users (username, email, password)
       VALUES ($1,$2,$3)
       RETURNING id, username, email`,
      [username, email, hashed]
    );

    const token = makeToken(rows[0]);

    const device = deviceId || getClientIp(req);
    await saveTokenToDB(rows[0].id, token, device);

    res.json({ token, user: rows[0] });
  } catch (err) {
    console.error("REGISTER ERROR:", err);
    res.status(500).json({ message: "Registration failed" });
  }
});

app.post("/auth/login", async (req, res) => {
  try {
    const { email, password, deviceId } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password required" });
    }

    const result = await pool.query(
      "SELECT * FROM users_data.users WHERE email=$1",
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const user = result.rows[0];

    if (!user.password) {
      return res.status(401).json({ message: "Use Google to sign in" });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = makeToken(user);

    const device = deviceId || getClientIp(req);
    await saveTokenToDB(user.id, token, device);

    res.json({
      token,
      user: { id: user.id, username: user.username, email: user.email },
    });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ message: "Login failed" });
  }
});

app.post("/auth/logout", requireAuth, async (req, res) => {
  try {
    await clearTokenInDB(req.user.id);
    res.json({ message: "Logged out successfully" });
  } catch (err) {
    console.error("LOGOUT ERROR:", err);
    res.status(500).json({ message: "Logout failed" });
  }
});

app.post("/auth/activity", requireAuth, async (req, res) => {
  try {
    await pool.query(
      `UPDATE users_data.users SET last_activity = NOW() WHERE id = $1`,
      [req.user.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error("ACTIVITY ERROR:", err);
    res.status(500).json({ message: "Activity update failed" });
  }
});

app.get(
  "/auth/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

app.get(
  "/auth/google/callback",
  passport.authenticate("google", {
    failureRedirect: `${CLIENT_URL}/login?error=google`,
  }),
  async (req, res) => {
    const token = makeToken(req.user);

    const device = getClientIp(req);
    await saveTokenToDB(req.user.id, token, device);

    res.redirect(`${CLIENT_URL}/auth/callback?token=${token}`);
  }
);

app.get("/auth/me", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, username, email, created_at
       FROM users_data.users
       WHERE id=$1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(result.rows[0]);
  } catch {
    res.status(500).json({ message: "Failed" });
  }
});

const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".zip", ".rar"];

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(__dirname, "uploads");
    if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath);
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_EXTENSIONS.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Only PDF, DOCX, ZIP, and RAR files are allowed"), false);
  }
};

const upload = multer({ storage, fileFilter });

app.get("/auth/me", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, username, email, created_at
       FROM users_data.users
       WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    res.json({
      user: result.rows[0],
    });
  } catch (err) {
    console.error("ME ERROR:", err);

    res.status(500).json({
      message: "Failed to fetch user",
    });
  }
});

app.get("/file/:id/view", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT * FROM users_data.resume WHERE id=$1 AND user_id=$2`,
      [id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "File not found" });
    }

    const file = result.rows[0];

    const fullPath = path.isAbsolute(file.filepath)
      ? file.filepath
      : path.join(__dirname, file.filepath);

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: "File missing on disk" });
    }

    res.sendFile(fullPath);
  } catch (err) {
    console.error("VIEW ERROR:", err);
    res.status(500).json({ message: "Could not retrieve file" });
  }
});

app.delete("/file/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT * FROM users_data.resume WHERE id=$1 AND user_id=$2`,
      [id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "File not found" });
    }

    const file = result.rows[0];
    const fullPath = path.isAbsolute(file.filepath)
      ? file.filepath
      : path.join(__dirname, file.filepath);

    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);

    await pool.query("DELETE FROM users_data.resume WHERE id=$1", [id]);

    res.json({ message: "Deleted successfully" });
  } catch (err) {
    console.error("DELETE ERROR:", err);
    res.status(500).json({ message: "Delete failed", error: err.message });
  }
});

app.post("/upload", requireAuth, upload.array("files"), async (req, res) => {
  try {
    let sources = req.body.sources || [];
    if (!Array.isArray(sources)) sources = [sources];

    const ip = getClientIp(req);
    const userId = req.user.id;
    const resultFiles = [];

    for (let i = 0; i < req.files.length; i++) {
      const file = req.files[i];
      const source = sources[i] || null;
      const filename = file.originalname.trim();

      const existing = await pool.query(
        `SELECT id FROM users_data.resume WHERE filename=$1 AND user_id=$2`,
        [filename, userId]
      );

      if (existing.rows.length > 0) continue;

      const { rows } = await pool.query(
        `INSERT INTO users_data.resume
         (filename, filepath, folder_name, file_count, ip_address, user_id)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING id`,
        [filename, file.path, source, 1, ip, userId]
      );

      resultFiles.push({
        id: rows[0].id,
        filename,
        folder_name: source,
        file_count: 1,
        ip_address: ip,
      });
    }

    res.json({ message: "Upload completed", files: resultFiles });
  } catch (err) {
    console.error("UPLOAD ERROR:", err);
    res.status(500).json({ message: err.message || "Upload failed" });
  }
});

app.get("/files", requireAuth, async (req, res) => {
  try {
    const data = await pool.query(
      `SELECT r.*, u.username
       FROM users_data.resume r
       LEFT JOIN users_data.users u ON r.user_id = u.id
       WHERE r.user_id = $1
       ORDER BY r.id DESC`,
      [req.user.id]
    );

    res.json(data.rows);
  } catch (err) {
    console.error("FILES ERROR:", err);
    res.status(500).json({ message: "Failed to fetch files" });
  }
});

app.get("/debug/file/:id", requireAuth, async (req, res) => {
  const result = await pool.query(
    "SELECT id, filename, filepath FROM users_data.resume WHERE id=$1",
    [req.params.id]
  );

  if (!result.rows.length) return res.json({ error: "not found in db" });

  const fp = result.rows[0].filepath;
  const abs = path.isAbsolute(fp) ? fp : path.join(__dirname, fp);

  res.json({
    stored_filepath: fp,
    is_absolute: path.isAbsolute(fp),
    resolved_path: abs,
    exists: fs.existsSync(abs),
    __dirname,
  });
});

app.use((err, req, res, next) => {
  console.error("GLOBAL ERROR:", err.message);
  res.status(400).json({ message: err.message || "Something went wrong" });
});

app.listen(5000, () => {
  console.log("Server running on :5000");
});