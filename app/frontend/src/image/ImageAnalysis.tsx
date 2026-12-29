import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  ArrowDownToLine,
  CircleCheck,
  CloudUpload,
  FileWarning,
  FolderOpen,
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  ScanLine,
  X,
} from "lucide-react";
import { SampleCards } from "../SampleCards";
import type { useModel } from "../useModel";
import { useAnalysis } from "./useAnalysis";
import { ModelGate, Thresholds } from "./Settings";
import { Viewer } from "./Viewer";
import { Results } from "./Results";
import { Export } from "./Export";
import { samples, type Settings } from "./types";
import "./image.css";

import type { SavedImage } from "../history/api";
type Props = {
  session: ReturnType<typeof useAnalysis>;
  model: ReturnType<typeof useModel>;
  reviewingWhileBusy?: boolean;
};

// Opening History is a separate review and must not replace an ongoing analysis.
export function SavedImageAnalysis({
  model,
  saved,
  active,
}: Pick<Props, "model"> & { saved: SavedImage; active: Props["session"] }) {
  const navigate = useNavigate();
  const review = useAnalysis(model.state === "ready", saved);
  const busy = active.pending || active.decoding;
  return (
    <ImageAnalysis
      model={model}
      reviewingWhileBusy={busy}
      session={{
        ...review,
        clear: () => {
          if (!busy) active.clear();
        },
        run: async (settings) => {
          if (busy) return;
          void active.run(settings, saved);
          navigate("/image", { replace: true });
        },
      }}
    />
  );
}
export function ImageAnalysis({ model, session, reviewingWhileBusy }: Props) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const picker = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [draft, setDraft] = useState<Settings>();
  const [hovered, hover] = useState<string | null>(null);
  const ready = model.state === "ready";
  const {
    source,
    result,
    settings,
    setSettings,
    inputError,
    error,
    pending,
    decoding,
    choose,
    run,
    selected,
    setSelected,
    enabled,
    filter,
  } = session;
  const sample = samples.find((item) => item.id === params.get("sample"));
  useEffect(() => {
    if (sample) void choose(sample);
  }, [sample, choose]);
  function consumeSample() {
    if (sample) navigate("/image", { replace: true });
  }
  const visible =
    result?.detections.filter((item) => enabled[item.class_id]) ?? [];
  const busy = pending || decoding;
  const completed = result && !pending;
  function reset() {
    session.clear();
    hover(null);
    navigate("/image", { replace: true });
  }
  function select(id: string | null) {
    setSelected(id);
    hover(null);
  }
  const openSettings = () => setDraft(settings);
  const change = (files: File[]) => {
    if (files.length) {
      select(null);
      consumeSample();
      void choose(files);
    }
  };
  const status = pending
    ? "Analyzing"
    : error
      ? "Analysis failed"
      : result
        ? "Complete"
        : !ready
          ? model.state === "loading"
            ? "Loading model…"
            : "Model unavailable"
          : "Ready to analyze";
  const preview = (
    <>
      <Thresholds value={settings} change={setSettings} locked={busy} />
      <section className="ia-panel ia-run">
        <div className="ia-split">
          <p>Model</p>
          <b>{model.data?.model}</b>
        </div>
        <div className="ia-split">
          <p>Device</p>
          <b>{ready ? model.data?.device : "Unavailable"}</b>
        </div>
        <hr />
        {error && (
          <p className="ia-bad" role="alert">
            {error}
          </p>
        )}
        <button
          className="ia-btn primary"
          disabled={!ready || busy}
          onClick={() => {
            consumeSample();
            void run();
          }}
        >
          {pending ? (
            <>
              <LoaderCircle className="ia-spin" />
              Analyzing…
            </>
          ) : error ? (
            <>
              <RotateCcw />
              Try again
            </>
          ) : (
            <>
              <ScanLine />
              Analyze image
            </>
          )}
        </button>
      </section>
    </>
  );
  return (
    <div className="ia">
      <input
        ref={picker}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          change(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <div className="ia-split ia-heading">
        <div className="ia-row">
          <h1>Image Analysis</h1>
          {source && (
            <span
              role="status"
              className={
                "ia-state " + (error ? "ia-bad" : completed ? "ia-success" : "")
              }
            >
              {completed && !error && <CircleCheck />}
              {status}
            </span>
          )}
        </div>
        {!source ? (
          <p>Analyze one image at a time.</p>
        ) : (
          <div className="ia-row">
            {!completed && (
              <button
                title="Remove image"
                aria-label="Remove image"
                onClick={reset}
                disabled={busy}
              >
                <X />
              </button>
            )}
            <button
              className="ia-btn"
              disabled={busy}
              onClick={completed ? reset : () => picker.current?.click()}
            >
              <ImagePlus />
              {reviewingWhileBusy
                ? "Return to image"
                : completed
                  ? "New image"
                  : "Change image"}
            </button>
            {completed && (
              <Export
                key={result.id}
                result={result}
                image={source.image}
                detections={visible}
              />
            )}
          </div>
        )}
      </div>
      {!source ? (
        <>
          <div className="ia-columns">
            <section
              className={"ia-drop " + (drag ? "drag" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(e.dataTransfer.types.includes("Files"));
              }}
              onDragLeave={() => setDrag(false)}
              onDragEnd={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                change([...e.dataTransfer.files]);
              }}
            >
              <div
                className={"ia-symbol " + (!drag && inputError ? "ia-bad" : "")}
              >
                {drag ? (
                  <ArrowDownToLine />
                ) : inputError ? (
                  <FileWarning />
                ) : (
                  <CloudUpload />
                )}
              </div>
              <h2>
                {drag
                  ? "Drop to preview"
                  : (inputError?.title ?? "Drop a road image here")}
              </h2>
              <p role={inputError ? "alert" : undefined}>
                {drag
                  ? "Release to add this image."
                  : (inputError?.message ??
                    "Drag and drop a single JPG, PNG or WebP image, or browse your files.")}
              </p>
              {!drag && (
                <button
                  className="ia-btn primary"
                  onClick={() => picker.current?.click()}
                >
                  <FolderOpen />
                  {inputError ? "Choose another image" : "Browse files"}
                </button>
              )}
            </section>
            <Thresholds value={settings} change={setSettings} />
          </div>
          <div className="ia-split ia-samples">
            <h2>Try a sample</h2>
            <p>Select an image to preview it.</p>
          </div>
          <SampleCards onPick={choose} />
        </>
      ) : (
        <>
          {inputError && (
            <p className="ia-bad" role="alert">
              {inputError.message}
            </p>
          )}
          <div className="ia-columns">
            <div className="ia-view">
              <Viewer
                key={result?.id ?? source.image.src}
                display={session.display}
                name={source.file.name}
                image={source.image}
                detections={completed ? visible : []}
                preview={!completed || !result.detections.length}
                selected={selected}
                hovered={hovered}
                onSelect={select}
                onHover={hover}
                overlay={
                  pending ? (
                    <div className="ia-busy">
                      <div>
                        <ScanLine />
                        <h2>Analyzing image…</h2>
                        <p>Checking for five damage classes</p>
                      </div>
                    </div>
                  ) : null
                }
              />
            </div>
            <aside>
              {completed ? (
                <>
                  {error && (
                    <div className="ia-panel" role="alert">
                      <p className="ia-bad">
                        {error} Showing previous results.
                      </p>
                      <button
                        className="ia-link"
                        disabled={!ready}
                        onClick={() => void run()}
                      >
                        Try again
                      </button>
                    </div>
                  )}
                  <Results
                    image={source.image}
                    result={result}
                    visible={visible}
                    enabled={enabled}
                    filter={filter}
                    selected={selected}
                    select={select}
                    hovered={hovered}
                    hover={hover}
                    settings={openSettings}
                  />
                </>
              ) : (
                preview
              )}
            </aside>
          </div>
        </>
      )}
      {draft && result && (
        <Thresholds
          value={draft}
          change={setDraft}
          close={() => setDraft(undefined)}
          locked={!ready || busy || reviewingWhileBusy}
          explanation={
            reviewingWhileBusy
              ? "Wait for the current image analysis to finish before running another."
              : undefined
          }
          apply={() => {
            setDraft(undefined);
            if (
              result.config.conf !== draft.conf ||
              result.config.iou !== draft.iou
            ) {
              select(null);
              void run(draft);
            }
          }}
        />
      )}
      {!ready && !result && !pending && (
        <ModelGate key={model.state} model={model} />
      )}
    </div>
  );
}
