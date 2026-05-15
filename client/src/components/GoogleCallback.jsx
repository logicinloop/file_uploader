import { useEffect } from "react";
import { useAuth } from "../context/useAuth";
import API from "../api";

export default function GoogleCallback() {
  const { login } = useAuth();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");

    if (token) {

      API.get("/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          login(token, res.data);
          window.location.replace("/");
        })
        .catch(() => {
          window.location.replace("/login");
        });
    } else {
      window.location.replace("/login");
    }
  }, [login]);

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <p className="auth-subtitle" style={{ textAlign: "center", marginTop: 0 }}>
          // signing you in…
        </p>
      </div>
    </div>
  );
}