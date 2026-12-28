import { useRef } from "react";
import { ChevronDown, RefreshCw, X } from "lucide-react";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "./ui/popover";

import config from "../../../model.json";
import type { useModel } from "../useModel";
const labels = {
  loading: [
    "Loading model",
    "Loading",
    "Loading weights. Saved results remain available.",
  ],
  ready: ["Model ready", "Ready", ""],
  error: [
    "Model error",
    "Error",
    "Model initialization failed. Check the service logs and retry.",
  ],
  offline: [
    "Model offline",
    "Offline",
    "New analyses are unavailable. You can still review saved results.",
  ],
};

export function ModelStatus({ model }: { model: ReturnType<typeof useModel> }) {
  const { state, data, pending, retry } = model;
  const trigger = useRef<HTMLButtonElement>(null);
  const [badge, status, message] = labels[state];
  const size = data?.input_size ?? config.input_size;
  return (
    <Popover>
      <PopoverTrigger
        ref={trigger}
        className={"badge " + state}
        aria-live="polite"
      >
        {badge}
        <ChevronDown size={14} />
      </PopoverTrigger>
      <PopoverContent
        className={"info " + state}
        aria-labelledby="model-title"
        sideOffset={0}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <div className="flex items-center justify-between border-b border-line">
          <h2 id="model-title">Model information</h2>
          <PopoverClose
            aria-label="Close"
            title="Close"
            className="hover:text-primary"
          >
            <X />
          </PopoverClose>
        </div>
        <dl
          title={
            state === "ready"
              ? undefined
              : "Configured model, input size and classes"
          }
        >
          <div>
            <dt>Model</dt>
            <dd>{data?.model ?? config.model}</dd>
          </div>
          <div>
            <dt>Device</dt>
            <dd>
              {state === "ready"
                ? data?.device
                : state === "loading"
                  ? "Detecting…"
                  : "Unavailable"}
            </dd>
          </div>
          <div>
            <dt>Input size</dt>
            <dd>{size + " × " + size + " px"}</dd>
          </div>
          <div>
            <dt>Classes</dt>
            <dd>{data?.classes ?? config.labels.length}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd className="pill">{status}</dd>
          </div>
        </dl>
        {message && <p>{message}</p>}
        {(state === "offline" || state === "error") && (
          <button className="retry" disabled={pending} onClick={retry}>
            <RefreshCw />
            Retry
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
