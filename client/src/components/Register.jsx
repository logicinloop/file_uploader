import { useState } from "react";
import { useAuth } from "../context/useAuth";
import API from "../api";

export default function Register({ onSwitch }) {
  const { login, getOrCreateDeviceId } = useAuth();

  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    confirm: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setForm((p) => ({
      ...p,
      [e.target.name]: e.target.value,
    }));

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");

    // ─────────────────────────────────────
    // VALIDATION
    // ─────────────────────────────────────
    if (form.password !== form.confirm) {
      return setError("Passwords don't match");
    }

    if (form.password.length < 6) {
      return setError("Password must be at least 6 characters");
    }

    setLoading(true);

    try {
      // ─────────────────────────────────────
      // GET DEVICE ID
      // ─────────────────────────────────────
      const deviceId = getOrCreateDeviceId();

      // ─────────────────────────────────────
      // REGISTER REQUEST
      // ─────────────────────────────────────
      const res = await API.post("/auth/register", {
        username: form.username,
        email: form.email,
        password: form.password,
        deviceId,
      });

      // ─────────────────────────────────────
      // SAVE SESSION
      // ─────────────────────────────────────
      login(res.data.token, res.data.user);
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = () => {
    window.location.href = "http://localhost:5000/auth/google";
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-header">
          <h2>resume uploader</h2>

          <p className="auth-subtitle">// create an account</p>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="auth-field">
            <label>username</label>

            <input
              type="text"
              name="username"
              placeholder="john_doe"
              value={form.username}
              onChange={handleChange}
              required
              autoComplete="username"
            />
          </div>

          <div className="auth-field">
            <label>email</label>

            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={handleChange}
              required
              autoComplete="email"
            />
          </div>

          <div className="auth-field">
            <label>password</label>

            <input
              type="password"
              name="password"
              placeholder="min. 6 characters"
              value={form.password}
              onChange={handleChange}
              required
              autoComplete="new-password"
            />
          </div>

          <div className="auth-field">
            <label>confirm password</label>

            <input
              type="password"
              name="confirm"
              placeholder="••••••••"
              value={form.confirm}
              onChange={handleChange}
              required
              autoComplete="new-password"
            />
          </div>

          <button
            type="submit"
            className="auth-btn primary"
            disabled={loading}
          >
            {loading ? "creating account…" : "create account →"}
          </button>
        </form>

        <div className="auth-divider">
          <span>or</span>
        </div>

        <button
          className="auth-btn google"
          onClick={handleGoogle}
          type="button"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 48 48"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />

            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />

            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />

            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />

            <path fill="none" d="M0 0h48v48H0z" />
          </svg>

          continue with google
        </button>

        <p className="auth-switch">
          have an account?{" "}
          <button
            type="button"
            className="auth-link"
            onClick={onSwitch}
          >
            sign in
          </button>
        </p>
      </div>
    </div>
  );
}