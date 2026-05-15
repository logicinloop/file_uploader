import { useState, useEffect, useRef, useCallback } from "react";
import { AuthContext } from "./authContext";
import API from "../api";

function getOrCreateDeviceId() {
  const KEY = "device_id";

  let id = localStorage.getItem(KEY);

  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }

  return id;
}

const INACTIVITY_MS = 25 * 60 * 1000;
const ACTIVITY_PING_INTERVAL_MS = 2 * 60 * 1000;

export function AuthProvider({ children }) {
  const hasToken = Boolean(localStorage.getItem("token"));

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(hasToken);

  const logoutTimer = useRef(null);
  const pingTimer = useRef(null);

  const logout = useCallback(async (reason = null) => {
    const token = localStorage.getItem("token");

    if (token) {
      try {
        await API.post(
          "/auth/logout",
          {},
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
      } catch (err) {
        console.error("Logout error:", err);
      }
    }

    localStorage.removeItem("token");

    setUser(null);

    clearTimeout(logoutTimer.current);
    clearInterval(pingTimer.current);

    if (reason) {
      const message =
        typeof reason === "string"
          ? reason
          : reason?.message || "Logged out";

      alert(message);
    }

    window.location.href = "/login";
  }, []);

  const resetTimer = useCallback(() => {
    clearTimeout(logoutTimer.current);

    logoutTimer.current = setTimeout(() => {
      logout("Logged out due to inactivity.");
    }, INACTIVITY_MS);
  }, [logout]);

  const startPing = useCallback(() => {
    clearInterval(pingTimer.current);

    pingTimer.current = setInterval(async () => {
      try {
        const token = localStorage.getItem("token");

        if (!token) return;

        await API.post(
          "/auth/activity",
          {},
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
      } catch (err) {
        console.error("Activity ping failed:", err);

        const code = err?.response?.data?.code;

        if (code === "SESSION_CONFLICT") {
          logout(
            "You were logged out because your account was accessed from another device."
          );
        } else if (
          code === "INACTIVITY_TIMEOUT" ||
          code === "SESSION_EXPIRED"
        ) {
          logout("Logged out due to inactivity.");
        } else {
          logout("Session expired. Please login again.");
        }
      }
    }, ACTIVITY_PING_INTERVAL_MS);
  }, [logout]);

  useEffect(() => {
    const token = localStorage.getItem("token");

    if (!token) {
      return;
    }

    let alive = true;

    const restoreSession = async () => {
      try {
        const res = await API.get("/auth/me", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!alive) return;

        const userData = res.data.user || res.data;

        if (!userData || !userData.id) {
          throw new Error("Invalid user data");
        }

        setUser(userData);

        resetTimer();
        startPing();
      } catch (err) {
        console.error("Session restore failed:", err);

        localStorage.removeItem("token");

        const code = err?.response?.data?.code;

        if (code === "SESSION_CONFLICT") {
          alert(
            "Your session ended because your account was logged in from another device."
          );
        } else if (
          code === "INACTIVITY_TIMEOUT" ||
          code === "SESSION_EXPIRED"
        ) {
          alert("Session expired due to inactivity.");
        }

        window.location.href = "/login";
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    };

    restoreSession();

    return () => {
      alive = false;
    };
  }, [resetTimer, startPing]);

  useEffect(() => {
    if (!user) return;

    const events = [
      "mousemove",
      "keydown",
      "click",
      "scroll",
      "touchstart",
    ];

    const handleActivity = () => {
      resetTimer();
    };

    events.forEach((event) => {
      window.addEventListener(event, handleActivity);
    });

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
    };
  }, [user, resetTimer]);

  const login = (token, userData) => {
    localStorage.setItem("token", token);

    setUser(userData);

    resetTimer();
    startPing();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        getOrCreateDeviceId,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}