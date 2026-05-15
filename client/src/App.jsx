import { useState, useEffect, useCallback } from "react";
import UploadBox from "./components/UploadBox";
import FilePreview from "./components/FilePreview";
import Login from "./components/Login";
import Register from "./components/Register";
import GoogleCallback from "./components/GoogleCallback";
import { useAuth } from "./context/useAuth";
import API from "./api";

function Toast({ toasts }) {
  return (
    <div className="toast-wrap">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

function AuthPage() {
  const [view, setView] = useState("login");
  if (view === "login") return <Login onSwitch={() => setView("register")} />;
  return <Register onSwitch={() => setView("login")} />;
}

export default function App() {
  const { user, loading, logout } = useAuth();
  const [files, setFiles] = useState([]);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((msg, type = "success") => {
    const id = Date.now();
    setToasts((p) => [...p, { id, msg, type }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 3000);
  }, []);

  const fetchFiles = useCallback(async () => {
    try {
      const res = await API.get("/files");
      setFiles(res.data);
    } catch {
      addToast("Failed to load files", "error");
    }
  }, [addToast]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    API.get("/files")
      .then((res) => { if (alive) setFiles(res.data); })
      .catch(() => addToast("Failed to load files", "error"));
    return () => { alive = false; };
  }, [user, addToast]);

  if (window.location.pathname === "/auth/callback") return <GoogleCallback />;

  if (loading) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <p className="auth-subtitle" style={{ textAlign: "center", marginTop: 0 }}>
            // loading…
          </p>
        </div>
      </div>
    );
  }

  if (!user) return <AuthPage />;

  return (
    <div className="container">
      {/* HEADER */}
      <div className="app-header">
        <div>
          <h2>File Upload System</h2>
          <p className="app-subtitle">// drag, drop, done.</p>
        </div>
        <div className="user-pill">
          <span className="user-name">@{user.username}</span>
          <button className="logout-btn" onClick={logout}>
            sign out
          </button>
        </div>
      </div>

      <UploadBox onUploadSuccess={fetchFiles} addToast={addToast} />
      <FilePreview files={files} onRefresh={fetchFiles} addToast={addToast} />

      <Toast toasts={toasts} />
    </div>
  );
}