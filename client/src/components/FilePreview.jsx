import { useState, useEffect } from "react";
import API from "../api";

function fileIcon(name = "") {
  const ext = name.split(".").pop().toLowerCase();

  if (ext === "pdf") {
    return { icon: "📕", color: "#da3633" };
  }

  if (ext === "docx") {
    return { icon: "📝", color: "#1a73e8" };
  }

  if (ext === "zip" || ext === "rar") {
    return { icon: "🗜️", color: "#f0a500" };
  }

  return { icon: "📄", color: "#8b949e" };
}

function FileViewer({ fileId, onClose }) {
  const token = localStorage.getItem("token");

  const src =
    `http://localhost:5000/file/${fileId}/view?token=${token}`;

  useEffect(() => {
    window.open(
      src,
      "_blank",
      "noopener,noreferrer"
    );

    onClose();
  }, [src, onClose]);

  return null;
}

export default function FilePreview({
  files,
  onRefresh,
  addToast,
}) {
  const [viewing, setViewing] = useState(null);

  const deleteFile = async (id) => {
    try {
      await API.delete(`/file/${id}`);

      addToast(
        "Deleted successfully",
        "success"
      );

      onRefresh();
    } catch {
      addToast(
        "Delete failed",
        "error"
      );
    }
  };

  return (
    <div>
      <div className="section-label">
        uploaded ({files.length})
      </div>

      {files.length === 0 && (
        <div className="empty-state">
          no uploads yet
        </div>
      )}

      {files.map((f) => {
        const { icon, color } =
          fileIcon(f.filename);

        return (
          <div
            className="file"
            key={f.id}
          >
            <span
              className="file-icon"
              style={{
                filter:
                  `drop-shadow(0 0 6px ${color}44)`,
              }}
            >
              {icon}
            </span>

            <div className="file-info">
              <div className="file-name">
                {f.filename}
              </div>

              <div className="file-meta">
                <span className="badge badge-count">
                  ×{f.file_count}
                </span>

                {f.username && (
                  <span className="badge badge-user">
                    @{f.username}
                  </span>
                )}

                {f.folder_name && (
                  <span className="badge badge-zip">
                    ZIP: {f.folder_name}
                  </span>
                )}

                {f.ip_address && (
                  <span className="badge badge-ip">
                    IP {f.ip_address}
                  </span>
                )}
              </div>
            </div>

            <div className="file-actions">
              <button
                className="view-btn"
                onClick={() =>
                  setViewing({
                    id: f.id,
                    filename: f.filename,
                  })
                }
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    marginRight: "5px",
                  }}
                >
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />

                  <circle
                    cx="12"
                    cy="12"
                    r="3"
                  />
                </svg>

                view
              </button>

              <button
                className="delete-btn"
                onClick={() =>
                  deleteFile(f.id)
                }
              >
                delete
              </button>
            </div>
          </div>
        );
      })}

      {viewing && (
        <FileViewer
          fileId={viewing.id}
          onClose={() =>
            setViewing(null)
          }
        />
      )}
    </div>
  );
}