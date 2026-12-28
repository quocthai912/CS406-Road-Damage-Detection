import { useEffect, useRef, useState } from "react";
import {
  CircleCheck,
  Download,
  FileText,
  Image,
  LoaderCircle,
  Table2,
  X,
} from "lucide-react";
import {
  createFile,
  download,
  type ExportData,
  type Format,
} from "./exportFile";
import "./export.css";

const formats = [
  ["PNG", "Annotated image", Image],
  ["CSV", "Detection data", Table2],
  ["PDF", "Analysis report", FileText],
] as const;

export function Export(data: ExportData) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<AbortController | null>(null);
  const [format, setFormat] = useState<Format>("PNG");
  const [status, setStatus] = useState<"idle" | "busy" | "error">("idle");
  const [notice, setNotice] = useState("");
  const count = data.detections.length;
  const busy = status === "busy";

  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);

  function close() {
    current.current?.abort();
    current.current = null;
    dialog.current?.close();
    setStatus("idle");
  }

  async function save() {
    if (current.current) return;
    const task = new AbortController();
    current.current = task;
    setStatus("busy");
    try {
      const file = await createFile(format, data);
      if (task.signal.aborted) return;
      download(file);
      setNotice(file.name);
      close();
    } catch {
      if (task.signal.aborted) return;
      current.current = null;
      setStatus("error");
    }
  }

  return (
    <>
      <button
        className="ia-btn primary"
        onClick={() => {
          setNotice("");
          dialog.current?.showModal();
        }}
      >
        <Download />
        Export results
      </button>
      <dialog
        className="export-dialog"
        aria-labelledby="export-title"
        ref={dialog}
        onCancel={close}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div>
          <div className="export-heading">
            <h2 id="export-title">Export results</h2>
            <button title="Close" aria-label="Close" onClick={close}>
              <X />
            </button>
          </div>
          <p>Choose a format for {data.result.image.name}.</p>
          <fieldset disabled={busy} aria-label="Export format">
            {formats.map(([type, label, Icon]) => (
              <label key={type}>
                <input
                  type="radio"
                  className="sr-only"
                  name="export-format"
                  value={type}
                  checked={format === type}
                  onChange={() => {
                    setFormat(type);
                    setStatus("idle");
                  }}
                />
                <Icon />
                {label}
                <span>{type}</span>
              </label>
            ))}
          </fieldset>
          {status === "error" ? (
            <div role="alert">
              Export failed. Your analysis is still available.
            </div>
          ) : (
            <p>
              Includes {count} visible detection{count === 1 ? "" : "s"} at
              original resolution.
            </p>
          )}
          <div className="export-actions">
            <button className="ia-btn" onClick={close}>
              <X />
              Cancel
            </button>
            <button
              className={"ia-btn" + (busy ? "" : " primary")}
              aria-live="polite"
              disabled={busy}
              onClick={save}
            >
              {busy ? (
                <>
                  <LoaderCircle className="motion-safe:animate-spin" />
                  Preparing {format}…
                </>
              ) : (
                <>
                  <Download />
                  {status === "error" ? "Retry export" : "Download " + format}
                </>
              )}
            </button>
          </div>
        </div>
      </dialog>
      {notice && (
        <div role="status" className="export-notice">
          <CircleCheck />
          <span>Download started · {notice}</span>
          <button
            title="Dismiss"
            aria-label="Dismiss"
            onClick={() => setNotice("")}
          >
            <X />
          </button>
        </div>
      )}
    </>
  );
}
