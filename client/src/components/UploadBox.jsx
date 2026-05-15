import { useState, useRef } from "react";
import API from "../api";
import JSZip from "jszip";

const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".zip"];

function getExt(name) {
  return name.split(".").pop().toLowerCase();
}

function isAllowed(name) {
  return ALLOWED_EXTENSIONS.includes("." + getExt(name));
}

function fileIcon(name) {
  const ext = getExt(name);

  if (ext === "pdf") return "📕";
  if (ext === "docx") return "📄";
  if (ext === "zip") return "📦";
  return "❌";
}

function formatSize(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadBox({ onUploadSuccess, addToast }) {
  const [selected, setSelected] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef();

  const processFiles = async (rawFiles) => {
    const items = [];

    for (const file of rawFiles) {
      const ext = getExt(file.name);

      if (!isAllowed(file.name)) {
        addToast(`❌ ${file.name} not allowed`, "error");
        continue;
      }

      if (ext === "zip") {
        const zip = await JSZip.loadAsync(file);

        for (const name in zip.files) {
          const entry = zip.files[name];

          if (!entry.dir) {
            if (!isAllowed(name)) {
              continue;
            }

            const blob = await entry.async("blob");

            items.push({
              file: new File([blob], name),
              source: file.name,
            });
          }
        }
      } else {
        items.push({ file, source: null });
      }
    }

    setSelected((p) => [...p, ...items]);
  };

  const handleChange = (e) =>
    processFiles(Array.from(e.target.files));

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    processFiles(Array.from(e.dataTransfer.files));
  };

  const removeFile = (i) =>
    setSelected((p) => p.filter((_, idx) => idx !== i));

  const uploadFiles = async () => {
    if (!selected.length) return;

    setUploading(true);

    try {
      const formData = new FormData();

      selected.forEach(({ file, source }) => {
        formData.append("files", file);
        formData.append("sources[]", source || "");
      });

      await API.post("/upload", formData);

      addToast(`Uploaded ${selected.length} file(s)`, "success");

      setSelected([]);
      onUploadSuccess();
    } catch {
      addToast("Upload failed", "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div
        className={`drop-zone${dragging ? " drag-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.zip"
          onChange={handleChange}
          style={{ display: "none" }}
        />

        <div className="drop-icon">⬆</div>

        <p className="drop-label">
          <strong>Choose files</strong> or drag here
        </p>

        <p className="drop-hint">
          Only .pdf, .docx, .zip allowed
        </p>
      </div>

      {selected.length > 0 && (
        <>
          <div className="section-label">
            queued ({selected.length})
          </div>

          {selected.map((item, i) => (
            <div className="file" key={i}>
              <span className="file-icon">
                {fileIcon(item.file.name)}
              </span>

              <div className="file-info">
                <div className="file-name">
                  {item.file.name}
                </div>

                <div className="file-meta">
                  <span className="badge badge-count">
                    {formatSize(item.file.size)}
                  </span>

                  {item.source && (
                    <span className="badge badge-zip">
                      ZIP: {item.source}
                    </span>
                  )}
                </div>
              </div>

              <button
                className="delete-btn"
                onClick={() => removeFile(i)}
              >
                remove
              </button>
            </div>
          ))}

          <button
            className="upload-btn"
            onClick={uploadFiles}
            disabled={uploading}
          >
            {uploading
              ? "uploading…"
              : `upload ${selected.length} file${
                  selected.length > 1 ? "s" : ""
                }`}
          </button>
        </>
      )}
    </div>
  );
}