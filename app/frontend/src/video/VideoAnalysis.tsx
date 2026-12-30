import { useRef, useState } from "react";
import {
  ArrowDownToLine,
  CircleCheck,
  Clock,
  Download,
  Film,
  FileWarning,
  FolderOpen,
  Lock,
  RefreshCw,
  ScanLine,
  Trash2,
  Upload,
  Video,
  WifiOff,
  X,
} from "lucide-react";
import { Link } from "react-router";
import type { useModel } from "../useModel";
import { Modal, ModelGate, Thresholds } from "../image/Settings";
import type { Settings } from "../image/types";
import type { useVideo } from "./useVideo";
import { Player } from "./Player";
import { Export } from "./Export";
import "./video.css";

type Props = {
  reviewingWhileBusy?: boolean;
  model: ReturnType<typeof useModel>;
  video: ReturnType<typeof useVideo>;
};
const mb = (n: number) => Number((n / 1048576).toFixed(2)) + " MiB";
function Input({
  video: v,
  browse,
}: {
  video: Props["video"];
  browse: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const t = v.transfer;
  const Icon = t
    ? Upload
    : drag
      ? ArrowDownToLine
      : v.invalid
        ? FileWarning
        : Video;
  return (
    <div className="va-input">
      <section
        className={"ia-drop" + (drag ? " drag" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          if (!t) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void v.choose(e.dataTransfer.files);
        }}
      >
        <div className={"ia-symbol " + (!drag && v.invalid ? "ia-bad" : "")}>
          <Icon />
        </div>
        {t ? (
          <>
            <h2>
              {t.fraction === 1 ? "Preparing preview…" : "Uploading video…"}
            </h2>
            <p>{t.name}</p>
            <div className="va-meter">
              <div className="ia-split">
                <small>
                  {mb(t.size * t.fraction)} of {mb(t.size)}
                </small>
                <b>{Math.floor(t.fraction * 100)}%</b>
              </div>
              <progress aria-label="Video upload" value={t.fraction} />
            </div>
            <button className="ia-btn" onClick={v.abort}>
              <X />
              Cancel upload
            </button>
          </>
        ) : drag ? (
          <>
            <h2>Drop to preview</h2>
            <p>Release to add this video.</p>
          </>
        ) : (
          <>
            <h2>
              {v.invalid ? "Unable to open video" : "Drop a road video here"}
            </h2>
            {v.invalid ? (
              <p role="alert">{v.invalid}</p>
            ) : (
              <p>
                Drag and drop one MP4, MOV or WebM file, or browse your files.
              </p>
            )}
            <button className="ia-btn primary" onClick={browse}>
              <FolderOpen />
              {v.invalid ? "Choose another video" : "Browse files"}
            </button>
          </>
        )}
      </section>
      <section className="ia-panel ia-split">
        <p className="ia-row">
          <Lock />
          Your video stays on this device.
        </p>
        <small>Local processing</small>
      </section>
    </div>
  );
}

function Progress({ video: v, model }: Props) {
  const { job: j, lost } = v;
  const done = j?.processed ?? 0,
    total = j?.total ?? v.source?.frames;
  const queued = !j || j.status === "queued",
    end = j?.status === "finalizing",
    cancel = j?.status === "cancelling";
  const Icon = lost
    ? WifiOff
    : queued || cancel
      ? Clock
      : end
        ? Film
        : ScanLine;
  return (
    <aside>
      <section className="ia-panel" role="status">
        <div className="ia-split">
          <h2>
            {lost
              ? "Connection interrupted"
              : queued
                ? "Waiting to start"
                : end
                  ? "Finalizing video…"
                  : cancel
                    ? "Cancelling analysis…"
                    : "Analyzing frames"}
          </h2>
          <Icon />
        </div>
        <hr />
        {(!queued || lost) && (
          <>
            <div className="ia-split">
              <strong className="va-percent">
                {end && total
                  ? done + " / " + total
                  : !total
                    ? done
                    : Math.floor((done / total) * 100) + "%"}
              </strong>
              <small>
                {total && !end
                  ? done + " of " + total + " frames"
                  : "frames analyzed"}
              </small>
            </div>
            {total && (
              <progress aria-label="Frames analyzed" max={total} value={done} />
            )}
            <hr />
          </>
        )}
        <p>
          {lost
            ? "Last confirmed progress. Reconnecting to the current job…"
            : queued
              ? "Your video is queued. Analysis will start when the model is available."
              : end
                ? "Saving and checking the results before playback."
                : cancel
                  ? "Waiting for the service to stop."
                  : "Every frame is checked for five damage classes. Playback will be available after processing."}
        </p>
      </section>
      <section className="ia-panel ia-run">
        <h2>Analysis settings</h2>
        <hr />
        <div className="ia-split">
          <p>Confidence threshold</p>
          <b>{Number((v.settings.conf * 100).toFixed(2))}%</b>
        </div>
        <div className="ia-split">
          <p>IoU threshold</p>
          <b>{v.settings.iou.toFixed(2)}</b>
        </div>
        <Hardware model={model} video={v} />
      </section>
      {lost && <p className="va-warn">Do not submit the video again.</p>}
    </aside>
  );
}
function Hardware({ model, video }: Props) {
  return (
    <>
      <div className="ia-split">
        <p>Model</p>
        <b>{video.job?.model ?? model.data?.model}</b>
      </div>
      <div className="ia-split">
        <p>Device</p>
        <b>{video.job?.device ?? model.data?.device ?? "Unavailable"}</b>
      </div>
    </>
  );
}

export function VideoAnalysis({ model, video: v, reviewingWhileBusy }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const [confirm, ask] = useState<string>();
  const [draft, edit] = useState<Settings>();
  const { source, job, active, settings } = v;
  const result = job?.status === "completed" ? job : undefined;
  const failed = v.error || job?.error;
  const cancelled = job?.status === "cancelled";
  const ready = model.state === "ready";
  const locked =
    v.cancelling || v.sending || v.lost || job?.status === "cancelling";
  const status = v.lost
    ? "Reconnecting"
    : failed
      ? "Analysis failed"
      : job
        ? {
            queued: "Queued",
            processing: "Processing",
            finalizing: "Finalizing",
            cancelling: "Cancelling",
            cancelled: "Cancelled",
            completed: "Complete",
            failed: "Analysis failed",
          }[job.status]
        : active
          ? "Starting"
          : ready
            ? "Ready to analyze"
            : "Model unavailable";
  const browse = () => picker.current?.click();
  const input = !source || v.transfer;
  return (
    <div className="ia va-page">
      <input
        hidden
        ref={picker}
        type="file"
        accept=".mp4,.mov,.webm"
        onChange={(e) => {
          if (e.target.files) void v.choose(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="ia-heading ia-split">
        <div className="ia-row">
          <h1>Video Analysis</h1>
          {!input && (
            <span
              className={
                "ia-state " +
                (result
                  ? "ia-success"
                  : cancelled
                    ? "va-warn"
                    : failed
                      ? "ia-bad"
                      : "")
              }
            >
              {result && <CircleCheck />}
              {status}
            </span>
          )}
        </div>
        {input ? (
          <p>Analyze one video at a time.</p>
        ) : active ? (
          <button
            className="ia-btn"
            disabled={locked}
            onClick={() => ask(active)}
          >
            <X />
            Cancel analysis
          </button>
        ) : (
          <div className="ia-row">
            <button className="ia-btn" onClick={v.clear}>
              <Video />
              {reviewingWhileBusy
                ? "Return to video"
                : result
                  ? "New video"
                  : "Change video"}
            </button>
            {result && <Export job={result} />}
          </div>
        )}
      </div>
      <div className="va-grid">
        {input ? (
          <Input video={v} browse={browse} />
        ) : (
          <Player
            key={source.id + (result?.id ?? "")}
            source={source}
            job={result}
            locked={!!active}
            onSettings={() => edit(settings)}
          />
        )}
        {active ? (
          <Progress video={v} model={model} />
        ) : (
          !result && (
            <aside>
              <Thresholds
                value={settings}
                change={v.change}
                locked={!!v.transfer}
              />
              {input ? (
                <section className="ia-panel va-how">
                  <h2>How it works</h2>
                  <hr />
                  <p>
                    <Film />
                    Preview your clip and check the settings.
                  </p>
                  <p>
                    <ScanLine />
                    Analyze each frame for five damage classes.
                  </p>
                  <p>
                    <Download />
                    Review the timeline and export your results.
                  </p>
                </section>
              ) : (
                <>
                  <section className="ia-panel ia-run">
                    <Hardware video={v} model={model} />
                  </section>
                  <section className="ia-panel ia-run va-actions">
                    {source.audio_warning && (
                      <p className="va-warn">{source.audio_warning}</p>
                    )}
                    {failed ? (
                      <p role="alert" className="ia-bad">
                        {failed}
                      </p>
                    ) : cancelled ? (
                      <p className="va-warn">
                        Analysis cancelled. No partial results saved.
                      </p>
                    ) : (
                      <p>
                        Analyze{" "}
                        {source.frames
                          ? "all " + source.frames + " frames"
                          : "every frame"}{" "}
                        using the selected thresholds.
                      </p>
                    )}
                    <button
                      className="ia-btn primary"
                      disabled={!ready}
                      onClick={() => v.run(settings)}
                    >
                      {failed ? <RefreshCw /> : <ScanLine />}
                      {failed
                        ? "Try again"
                        : cancelled
                          ? "Restart analysis"
                          : "Analyze video"}
                    </button>
                    {v.previous && (
                      <button className="ia-btn" onClick={v.restore}>
                        Restore previous results
                      </button>
                    )}
                  </section>
                </>
              )}
            </aside>
          )
        )}
      </div>
      {active && confirm === active && !locked && (
        <Modal title="Cancel analysis?" close={() => ask(undefined)}>
          <div className="ia-split">
            <h2>Cancel analysis?</h2>
            <button aria-label="Close" onClick={() => ask(undefined)}>
              <X />
            </button>
          </div>
          <hr />
          <p>
            Processing will stop and partial results will be discarded. You can
            restart using the same video.
          </p>
          <hr />
          <div className="ia-split">
            <button className="ia-btn" onClick={() => ask(undefined)}>
              <X />
              Keep processing
            </button>
            <button
              className="ia-btn ia-bad"
              onClick={() => {
                ask(undefined);
                void v.cancel();
              }}
            >
              <Trash2 />
              Cancel analysis
            </button>
          </div>
        </Modal>
      )}
      {result && draft && (
        <Thresholds
          value={draft}
          change={edit}
          locked={!ready || reviewingWhileBusy}
          unchanged={draft.conf === settings.conf && draft.iou === settings.iou}
          close={() => edit(undefined)}
          explanation={
            reviewingWhileBusy
              ? "Finish the current video task before changing thresholds."
              : "Changing thresholds requires a new run on all " +
                result.processed +
                " frames. Your previous results remain available until it succeeds."
          }
          apply={() => {
            edit(undefined);
            void v.run(draft);
          }}
        />
      )}
      {!ready && !active && !result && (
        <>
          <ModelGate key={model.state} model={model} />
          <Link className="ia-link va-back" to="/">
            Back to overview
          </Link>
        </>
      )}
    </div>
  );
}
