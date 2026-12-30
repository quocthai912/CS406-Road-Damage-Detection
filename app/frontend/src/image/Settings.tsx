import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw, X, LoaderCircle, ArrowLeft, Unplug } from "lucide-react";
import { Link } from "react-router";
import { defaults, type Settings } from "./types";
import type { useModel } from "../useModel";
import config from "../../../model.json";

export function Modal({
  children,
  close,
  title,
}: {
  children: ReactNode;
  close?: () => void;
  title: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className="ia-modal"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close?.();
      }}
    >
      <div>{children}</div>
    </dialog>
  );
}
export function ModelGate({ model }: { model: ReturnType<typeof useModel> }) {
  const [dismissed, dismiss] = useState(false);
  if (dismissed) return null;
  const loading = model.state === "loading";
  const title = loading ? "Loading model…" : "Model unavailable";
  return (
    <Modal title={title} close={() => dismiss(true)}>
      <div className="ia-center" role="status">
        <div className={"ia-symbol " + (loading ? "" : "ia-bad")}>
          {loading ? <LoaderCircle className="ia-spin" /> : <Unplug />}
        </div>
        <h2>{title}</h2>
        <p>
          {loading
            ? "Preparing " + config.model + " on this device."
            : model.state === "offline"
              ? "RoadVision could not connect to the local model. Check the service and try again."
              : "The model could not load. Check the local service logs and try again."}
        </p>
        <hr />
        {loading ? (
          <Link className="ia-btn primary" to="/">
            <ArrowLeft />
            Back to overview
          </Link>
        ) : (
          <button
            className="ia-btn primary"
            disabled={model.pending}
            onClick={model.retry}
          >
            <RefreshCw />
            Retry connection
          </button>
        )}
      </div>
    </Modal>
  );
}

type Props = {
  value: Settings;
  change: (settings: Settings) => void;
  locked?: boolean;
  close?: () => void;
  apply?: () => void;
  explanation?: string;
  unchanged?: boolean;
};
export function Thresholds({
  value,
  change,
  locked,
  close,
  apply,
  explanation,
  unchanged,
}: Props) {
  const content = (
    <>
      <div className="ia-split">
        <h2>Analysis settings</h2>
        <div className="ia-row">
          <button
            className="ia-link"
            disabled={locked}
            onClick={() => change(defaults)}
          >
            Reset
          </button>
          {close && (
            <button aria-label="Close settings" title="Close" onClick={close}>
              <X />
            </button>
          )}
        </div>
      </div>
      {(["conf", "iou"] as const).map((key) => {
        const confidence = key === "conf";
        const name = confidence ? "Confidence threshold" : "IoU threshold";
        const formatted = confidence
          ? Number((value[key] * 100).toFixed(2)) + "%"
          : value[key].toFixed(2);
        return (
          <div key={key} className="ia-threshold">
            <hr />
            <label>
              <span className="ia-split">
                <strong>{name}</strong>
                <b>{formatted}</b>
              </span>
              <input
                type="range"
                aria-label={name}
                aria-valuetext={formatted}
                disabled={locked}
                min={0}
                max={1}
                step={confidence ? 0.0001 : 0.01}
                value={value[key]}
                onChange={(e) =>
                  change({ ...value, [key]: e.target.valueAsNumber })
                }
                style={{
                  background:
                    "linear-gradient(90deg,var(--blue) " +
                    value[key] * 100 +
                    "%,#e1e8f3 0)",
                }}
              />
            </label>
            <div className="ia-split">
              <small>{confidence ? "0%" : "0.00"}</small>
              <small>{confidence ? "100%" : "1.00"}</small>
            </div>
          </div>
        );
      })}
    </>
  );
  if (!close) return <section className="ia-panel">{content}</section>;
  return (
    <Modal title="Analysis settings" close={close}>
      {content}
      <hr />
      <p>
        {explanation ??
          "Apply these thresholds to run a new analysis on this image."}
      </p>
      <hr />
      <div className="ia-split">
        <button className="ia-btn" onClick={close}>
          <X />
          Cancel
        </button>
        <button
          className="ia-btn primary"
          disabled={locked || unchanged}
          onClick={apply}
        >
          <RefreshCw />
          Apply &amp; reanalyze
        </button>
      </div>
    </Modal>
  );
}
