import { useLayoutEffect, useRef, useState } from "react";
import { colors, labels } from "../image/types";
import { fit, project, clamp } from "../image/geometry";
import type { Detection, Video } from "./types";

export type Interactions = {
  active?: string;
  selected?: string;
  onHover: (id?: string) => void;
  onSelect: (id: string) => void;
};
type Props = Interactions & { source: Video; items: Detection[] };

export function Overlay({
  source,
  items,
  active,
  selected,
  onHover,
  onSelect,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [{ width, height, dpr }, resize] = useState({
    width: 0,
    height: 0,
    dpr: 1,
  });
  useLayoutEffect(() => {
    const el = canvas.current!;
    function measure() {
      const { width, height } = el.getBoundingClientRect();
      resize({ width, height, dpr: devicePixelRatio });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  // The preview pads odd dimensions on the right and bottom for H.264.
  // Project with that coded size, but keep labels inside the source pixels.
  const { left, top, scale } = project(fit, width, height, {
    naturalWidth: source.width + (source.width % 2),
    naturalHeight: source.height + (source.height % 2),
  });
  const w = source.width * scale;
  const h = source.height * scale;
  useLayoutEffect(() => {
    if (!width || !height) return;
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    ctx.setTransform(el.width / width, 0, 0, el.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const {
      id,
      class_id,
      box: [x1, y1, x2, y2],
    } of items) {
      const line = active === id ? 3 : 2;
      ctx.lineWidth = line;
      ctx.globalAlpha = active && active !== id ? 0.38 : 1;
      ctx.strokeStyle = colors[class_id];
      ctx.strokeRect(
        left + x1 * scale + line / 2,
        top + y1 * scale + line / 2,
        Math.max(0, (x2 - x1) * scale - line),
        Math.max(0, (y2 - y1) * scale - line),
      );
    }
  }, [items, active, scale, left, top, width, height, dpr]);
  const tags: { x: number; y: number; size: number }[] = [];
  return (
    <>
      <canvas
        ref={canvas}
        width={Math.round(width * dpr)}
        height={Math.round(height * dpr)}
        aria-label="Detection overlay"
      />
      {items.map(({ class_id, confidence, box, id }) => {
        const [x, y, right, bottom] = box.map((v) => v * scale);
        const pct = Math.round(confidence * 100) + "%";
        const title = labels[class_id] + " " + pct;
        const font = clamp(width / 65, 12, 16);
        const size = Math.min(
          w,
          (active === id ? 15 : 2.4 + 0.7 * (pct.length - 1)) * font,
        );
        const tall = font * 2;
        const tx = clamp(x, 0, w - size);
        const preferred = clamp(y - tall, 0, h - tall);
        const ty =
          [
            preferred,
            y,
            bottom - tall,
            bottom,
            preferred - tall,
            preferred + tall,
          ].find(
            (v) =>
              v >= 0 &&
              v + tall <= h &&
              tags.every(
                (t) =>
                  t.x + t.size <= tx ||
                  t.x >= tx + size ||
                  Math.abs(t.y - v) >= tall,
              ),
          ) ?? preferred;
        tags.push({ x: tx, y: ty, size });
        return (
          <button
            key={id}
            className="vp-hit"
            title={title}
            aria-label={title}
            aria-pressed={selected === id}
            style={{
              left: left + x,
              top: top + y,
              width: right - x,
              height: bottom - y,
              opacity: active && active !== id ? 0.38 : 1,
              zIndex: active === id ? 2 : 1,
            }}
            onMouseEnter={() => onHover(id)}
            onMouseLeave={() => onHover()}
            onFocus={() => onHover(id)}
            onBlur={() => onHover()}
            onClick={() => onSelect(id)}
          >
            {w >= 4.6 * font && h >= tall && (
              <span
                style={{
                  left: tx - x,
                  top: ty - y,
                  borderColor: colors[class_id],
                  fontSize: font,
                  maxWidth: w,
                }}
              >
                {active === id ? title : pct}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}
