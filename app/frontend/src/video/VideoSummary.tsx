import { ScanSearch, Settings2 } from "lucide-react";
import { labels, colors } from "../image/types";
import { clock } from "./timeline";
import type { Detection, Job } from "./types";
import type { Interactions } from "./Overlay";

type Props = Interactions & {
  job: Job;
  filters: boolean[];
  onFilter: (next: boolean[]) => void;
  onSettings?: () => void;
  items: Detection[];
  count?: number;
  time: number;
};

export function VideoSummary({
  job,
  filters,
  onFilter,
  onSettings,
  items,
  count,
  time,
  active,
  selected,
  onHover,
  onSelect,
}: Props) {
  const stats = job.stats!;
  const all = filters.every(Boolean);
  const detail = items.find((d) => d.id === selected);
  return (
    <aside className="vp-sidebar">
      <div className="ia-panel">
        <div className="ia-split">
          <h2>Video summary</h2>
          <small>{clock(job.video.duration)}</small>
        </div>
        <div className="ia-metrics">
          <div>
            <strong>{stats.total_detections}</strong>
            <small>Detections</small>
          </div>
          <div>
            <strong>
              {stats.frames_with_detections} / {job.processed}
            </strong>
            <small>Frames with hits</small>
          </div>
          <div>
            <strong>
              {stats.average_confidence === null
                ? "—"
                : (stats.average_confidence * 100).toFixed(1) + "%"}
            </strong>
            <small>Avg. conf.</small>
          </div>
        </div>
        <hr />
        <small>
          {stats.total_detections
            ? "Blue segments mark frames with detections. The same damage may appear more than once."
            : "No frames matched the thresholds."}
        </small>
      </div>
      {stats.total_detections === 0 ? (
        <div className="ia-panel ia-center ia-none">
          <div className="ia-symbol">
            <ScanSearch />
          </div>
          <h2>No detections</h2>
          <p>
            No detections met the thresholds across {job.processed} frames. This
            does not rule out road damage.
          </p>
          <button className="ia-btn" onClick={onSettings}>
            <Settings2 />
            Adjust settings
          </button>
        </div>
      ) : (
        <>
          <div className="ia-panel">
            <div className="ia-split">
              <h2>Frames by class</h2>
              <button
                className="ia-link"
                onClick={() => onFilter(filters.map(() => !all))}
              >
                {all ? "Hide all" : "Show all"}
              </button>
            </div>
            {labels.map((label, i) => (
              <label className="ia-class" key={label}>
                <input
                  type="checkbox"
                  aria-label={label}
                  checked={filters[i]}
                  onChange={() =>
                    onFilter(
                      filters.map((enabled, j) =>
                        i === j ? !enabled : enabled,
                      ),
                    )
                  }
                />
                <i className="dot" style={{ background: colors[i] }} />
                {label}
                <span className="vp-bar">
                  <i
                    style={{
                      background: colors[i],
                      width:
                        (stats.class_frames[i] / job.processed) * 100 + "%",
                    }}
                  />
                </span>
                <b>{stats.class_frames[i]}</b>
              </label>
            ))}
            <small>
              One count per class per frame. Filters only change playback and
              this frame’s list.
            </small>
          </div>
          <div className="ia-panel vp-list">
            <div className="ia-split">
              <h2>Current frame</h2>
              <small>{clock(time)}</small>
            </div>
            {!items.length && (
              <p>
                {count === undefined
                  ? "Loading frame data…"
                  : count
                    ? "All detections in this frame are hidden by filters."
                    : "No detections in this frame."}
              </p>
            )}
            {items.map(({ id, class_id, confidence }) => (
              <button
                key={id}
                aria-pressed={selected === id}
                className={id === active ? "highlight" : ""}
                onMouseEnter={() => onHover(id)}
                onMouseLeave={() => onHover()}
                onFocus={() => onHover(id)}
                onBlur={() => onHover()}
                onClick={() => onSelect(id)}
              >
                <i className="dot" style={{ background: colors[class_id] }} />
                {labels[class_id]}
                <b>{Math.round(confidence * 100)}%</b>
              </button>
            ))}
            {detail && (
              <small>
                {labels[detail.class_id]} ·{" "}
                {(detail.confidence * 100).toFixed(2)}% · Box (px){" "}
                {detail.box.map((n) => Math.round(n)).join(", ")}
              </small>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
