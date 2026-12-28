import { useLayoutEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ScanSearch,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { colors, labels, type Detection, type Analysis } from "./types";

function Crop({
  image,
  item,
  detail = false,
}: {
  image: HTMLImageElement;
  item: Detection;
  detail?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const [x, y, r, b] = item.box;
    const el = canvas.current!;
    const scale = Math.min(
      1,
      (detail ? 1200 : 160) / (r - x),
      (detail ? 800 : 100) / (b - y),
    );
    el.width = Math.max(1, Math.round((r - x) * scale));
    el.height = Math.max(1, Math.round((b - y) * scale));
    el.getContext("2d")!.drawImage(
      image,
      x,
      y,
      r - x,
      b - y,
      0,
      0,
      el.width,
      el.height,
    );
  }, [image, item, detail]);
  return <canvas ref={canvas} aria-label={labels[item.class_id] + " crop"} />;
}
function Dot({ id }: { id: number }) {
  return <span className="dot" style={{ background: colors[id] }} />;
}
const percent = (value: number) => Math.round(value * 100) + "%";

type Props = {
  image: HTMLImageElement;
  result: Analysis;
  visible: Detection[];
  enabled: boolean[];
  filter: (next: boolean[]) => void;
  selected: string | null;
  hovered: string | null;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  settings: () => void;
};
export function Results({
  image,
  result,
  visible,
  enabled,
  filter,
  selected,
  hovered,
  select,
  hover,
  settings,
}: Props) {
  const total = result.detections.length;
  const count = visible.length;
  const index = visible.findIndex((item) => item.id === selected);
  const item = visible[index];
  const counts = labels.map(
    (_, i) => result.detections.filter((d) => d.class_id === i).length,
  );
  const all = enabled.every(Boolean);
  return (
    <>
      <section className="ia-panel">
        <div className="ia-split">
          <h2>Results</h2>
          <button className="ia-link" onClick={settings}>
            <SlidersHorizontal />
            Settings
          </button>
        </div>
        <div className="ia-metrics" aria-live="polite">
          <div>
            <strong>{count}</strong>
            <small>Objects</small>
          </div>
          <div>
            <strong>
              {count
                ? percent(
                    visible.reduce((sum, d) => sum + d.confidence, 0) / count,
                  )
                : "—"}
            </strong>
            <small>Avg. confidence</small>
          </div>
          <div>
            <strong
              title={"Total processing: " + result.total_ms.toFixed(1) + " ms"}
            >
              {result.inference_ms.toFixed(1)}
              <span>ms</span>
            </strong>
            <small>Inference</small>
          </div>
        </div>
      </section>
      {!total ? (
        <section className="ia-panel ia-center ia-none">
          <div className="ia-symbol">
            <ScanSearch />
          </div>
          <h2>No detections</h2>
          <p>
            No objects met the current thresholds. This does not rule out road
            damage.
          </p>
          <button className="ia-btn" onClick={settings}>
            <SlidersHorizontal />
            Adjust settings
          </button>
        </section>
      ) : item ? (
        <section className="ia-panel ia-detail">
          <div className="ia-split">
            <h2>Detection details</h2>
            <button
              onClick={() => select(null)}
              title="Close"
              aria-label="Close details"
            >
              <X />
            </button>
          </div>
          <Crop image={image} item={item} detail />
          <div className="ia-split">
            <strong className="ia-row">
              <Dot id={item.class_id} />
              {labels[item.class_id]}
            </strong>
            <strong>{percent(item.confidence)}</strong>
          </div>
          <hr />
          <div className="ia-split">
            <p>Box size</p>
            <b>
              {Math.round(item.box[2] - item.box[0])} ×{" "}
              {Math.round(item.box[3] - item.box[1])} px
            </b>
          </div>
          <div className="ia-split">
            <button className="ia-link" onClick={() => select(null)}>
              Back to results
            </button>
            <div className="ia-row">
              <button
                className="ia-btn"
                aria-label="Previous detection"
                title="Previous detection"
                onClick={() => select(visible[(index + count - 1) % count].id)}
              >
                <ChevronLeft />
              </button>
              {index + 1} / {count}
              <button
                className="ia-btn"
                aria-label="Next detection"
                title="Next detection"
                onClick={() => select(visible[(index + 1) % count].id)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="ia-panel">
            <div className="ia-split">
              <h2>Damage classes</h2>
              <button
                className="ia-link"
                onClick={() => filter(enabled.map(() => !all))}
              >
                {all ? "Hide all" : "Show all"}
              </button>
            </div>
            <div className="ia-bar">
              {counts.map((n, i) =>
                enabled[i] && n > 0 ? (
                  <span key={i} style={{ background: colors[i], flex: n }} />
                ) : null,
              )}
            </div>
            {labels.map((label, i) => (
              <label className="ia-class" key={label}>
                <input
                  type="checkbox"
                  checked={enabled[i]}
                  onChange={() =>
                    filter(enabled.map((yes, j) => (i === j ? !yes : yes)))
                  }
                />
                <Dot id={i} />
                {label}
                <b>{counts[i]}</b>
              </label>
            ))}
          </section>
          <section className="ia-panel ia-list">
            <div className="ia-split">
              <h2>Detections</h2>
              <p>
                {count} of {total} shown
              </p>
            </div>
            {!count ? (
              <>
                <p>All detections are hidden by filters.</p>
                <button
                  className="ia-link"
                  onClick={() => filter(enabled.map(() => true))}
                >
                  Show all classes
                </button>
              </>
            ) : (
              <div className="ia-items">
                {visible.map((d) => (
                  <button
                    key={d.id}
                    className={hovered === d.id ? "highlight" : ""}
                    onMouseEnter={() => hover(d.id)}
                    onMouseLeave={() => hover(null)}
                    onFocus={() => hover(d.id)}
                    onBlur={() => hover(null)}
                    onClick={() => select(d.id)}
                  >
                    <Crop image={image} item={d} />
                    {labels[d.class_id]}
                    <b>{percent(d.confidence)}</b>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
