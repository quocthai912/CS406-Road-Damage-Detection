import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import {
  ArrowUpRight,
  Download,
  FileText,
  Film,
  FolderOpen,
  Image,
  Play,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { labels, colors } from "../image/types";
import { ExportDialog } from "../image/Export";
import { createFile, download } from "../image/exportFile";
import { prepare } from "../video/Export";
import { clock } from "../video/timeline";
import {
  loadImage,
  request,
  root,
  type Entry,
  type Detail,
  type Listing,
} from "./api";

export function when(entry: Entry) {
  const date = new Date(entry.created_at);
  return [
    date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
  ];
}
export function Result({ item }: { item: Entry }) {
  return item.kind === "video" ? (
    <>
      <b>
        {item.hits} / {item.frames} frames
      </b>
      <small>with detections</small>
    </>
  ) : item.count ? (
    <b>
      {item.count} detection{item.count === 1 ? "" : "s"}
    </b>
  ) : (
    <span className="hs-muted">No detections</span>
  );
}
export function Classes({ item }: { item: Entry }) {
  const ids = item.classes;
  return !ids.length ? (
    <>—</>
  ) : (
    <span className="hs-classes" title={ids.map((i) => labels[i]).join(", ")}>
      {ids.map((i) => (
        <i key={i} aria-label={labels[i]} style={{ background: colors[i] }} />
      ))}
      {ids.length === 1
        ? labels[ids[0]]
        : (ids.length === labels.length ? "All " : "") +
          ids.length +
          " classes"}
    </span>
  );
}

function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close?: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>("[data-cancel]")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={"hs-dialog" + (wide ? " wide" : "")}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close?.();
      }}
    >
      <div>
        <div className="ia-split">
          <h2>{title}</h2>
          <button
            className="hs-icon"
            disabled={!close}
            aria-label="Close"
            title="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({
  item,
  list,
  busy,
  error,
  close,
  submit,
}: {
  item?: Entry;
  list: Listing;
  busy: boolean;
  error: string;
  close: () => void;
  submit: () => void;
}) {
  const n = list.total - list.images;
  return (
    <Dialog
      title={
        item ? "Delete this result?" : "Clear all " + list.total + " results?"
      }
      close={busy ? undefined : close}
    >
      <div className="ia-row hs-delete">
        <span>
          <Trash2 />
        </span>
        <div>
          <b>{item?.name ?? "All images and videos"}</b>
          <small>
            {item
              ? when(item).join(" · ")
              : list.images +
                " image" +
                (list.images === 1 ? "" : "s") +
                " and " +
                n +
                " video" +
                (n === 1 ? "" : "s") +
                " in this session"}
          </small>
        </div>
      </div>
      <p>
        This permanently removes{" "}
        {item ? "this saved result" : "all saved results"} and associated
        temporary files. Your original files and previous downloads are
        unaffected.
      </p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button data-cancel disabled={busy} className="ia-btn" onClick={close}>
          Cancel
        </button>
        <button disabled={busy} className="ia-btn hs-danger" onClick={submit}>
          <Trash2 />
          {busy ? "Deleting…" : item ? "Delete result" : "Clear history"}
        </button>
      </footer>
    </Dialog>
  );
}

function Preview({
  item,
  data,
  close,
  save,
}: {
  item: Entry;
  data: Detail;
  close: () => void;
  save: () => void;
}) {
  const { config, model } = data.result;
  const [playing, play] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const image = data.kind === "image";
  return (
    <Dialog title={item.name} close={close} wide>
      <div className="hs-detail">
        <div className="hs-original">
          {image ? (
            <img src={root + "/" + item.id + "/image"} alt={item.name} />
          ) : (
            <>
              <video
                ref={video}
                poster={root + "/" + item.id + "/thumbnail"}
                src={"/api/video/" + data.result.video.id + "/media"}
                controls={playing}
                onEnded={() => play(false)}
                preload="auto"
                playsInline
              />
              {!playing && (
                <button
                  aria-label="Play preview"
                  onClick={() => {
                    play(true);
                    void video.current?.play();
                  }}
                >
                  <Play fill="currentColor" />
                </button>
              )}
            </>
          )}
        </div>
        <div className="hs-meta">
          <small>{when(item).join("　·　")}</small>
          <div className="hs-result">
            <Result item={item} />
          </div>
          <dl>
            <div>
              <dt>{image ? "Resolution" : "Duration"}</dt>
              <dd>
                {image
                  ? item.width + " × " + item.height
                  : clock(data.result.video.duration)}
              </dd>
            </div>
            <div>
              <dt>Classes</dt>
              <dd>
                <Classes item={item} />
              </dd>
            </div>
            <div>
              <dt>{image ? "File type" : "Total boxes"}</dt>
              <dd>
                {image ? data.mime.split("/")[1].toUpperCase() : item.count}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <p className="hs-note">
        {!item.count
          ? "No boxes passed the saved thresholds. Review the source before drawing conclusions."
          : image
            ? "Original preview · Open the saved result to inspect boxes and confidence scores."
            : "A defect may appear in multiple frames. The " +
              item.count +
              " boxes do not represent a count of unique defects."}
      </p>
      <div className="ia-split hs-config">
        <small>{model}</small>
        <b>
          Confidence {Number((config.conf * 100).toFixed(2))}%　·　IoU{" "}
          {config.iou.toFixed(2)}
        </b>
      </div>
      <footer>
        <button className="ia-btn" onClick={save}>
          <Download />
          Download
        </button>
        <Link className="ia-btn primary" to={"/" + item.kind + "/" + item.id}>
          <ArrowUpRight />
          Open in {image ? "Image" : "Video"} Analysis
        </Link>
      </footer>
    </Dialog>
  );
}

export function Inspect({
  item,
  action,
  close,
  started,
  save,
  choose,
}: {
  item: Entry;
  action: "view" | "download";
  close: () => void;
  started: (name: string) => void;
  save: () => void;
  choose: () => void;
}) {
  const [data, set] = useState<Detail | null>();
  const [busy, pending] = useState(false);
  const [error, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request<Detail>(root + "/" + item.id, controller.signal)
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted) set(null);
      });
    return () => controller.abort();
  }, [item.id]);
  if (data === undefined)
    return (
      <Dialog title="Opening result…" close={close}>
        <p>Loading saved data…</p>
      </Dialog>
    );
  if (
    !data ||
    (data.kind === "video" && !data.metadata) ||
    (data.kind === "image" && !data.available)
  )
    return (
      <Dialog title="Result unavailable" close={close}>
        <p role="alert">
          Could not load the saved result. Refresh history and try again.
        </p>
      </Dialog>
    );
  if (data.kind === "video" && !data.available) {
    const csv = async () => {
      pending(true);
      fail(false);
      try {
        const file = await prepare(
          data.result,
          "CSV",
          new AbortController().signal,
        );
        download(file);
        started(file.name);
        close();
      } catch {
        fail(true);
      } finally {
        pending(false);
      }
    };
    return (
      <Dialog title="Saved video unavailable" close={busy ? undefined : close}>
        <p>
          The temporary video for {item.name} is missing. You can still download
          the saved detection table or select the original file for a new
          analysis.
        </p>
        {error && <p role="alert">Download failed. Try again.</p>}
        <footer>
          <button className="ia-btn" disabled={busy} onClick={csv}>
            <Table2 />
            {busy ? "Preparing…" : "Download CSV"}
          </button>
          <button className="ia-btn primary" disabled={busy} onClick={choose}>
            <FolderOpen />
            Choose video
          </button>
        </footer>
      </Dialog>
    );
  }
  if (action === "view")
    return <Preview item={item} data={data} close={close} save={save} />;
  const props = {
    description: item.name + "　·　All classes",
    scope: "Includes all saved detections, regardless of viewing filters.",
    history: { close, started },
  };
  return data.kind === "image" ? (
    <ExportDialog
      {...props}
      formats={
        [
          ["PNG", "Annotated image", Image],
          ["CSV", "Detection table", Table2],
          ["PDF", "Summary report", FileText],
        ] as const
      }
      prepare={async (format, signal) => {
        const { source, result } = await loadImage(data, signal);
        return createFile(format, {
          image: source.image,
          result,
          detections: result.detections,
        });
      }}
    />
  ) : (
    <ExportDialog
      {...props}
      scope={props.scope + " " + (data.result.video.audio_warning ?? "")}
      formats={
        [
          ["MP4", "Annotated video", Film],
          ["CSV", "Detection table", Table2],
          ["PDF", "Summary report", FileText],
        ] as const
      }
      prepare={(format, signal) => prepare(data.result, format, signal)}
    />
  );
}
