import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  ChevronsLeftRight,
  Columns2,
  EyeOff,
  FileImage,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scan,
} from "lucide-react";
import { clamp, fit, project, type View } from "./geometry";
import { colors, labels, type Detection } from "./types";
import "./viewer.css";

export function useDisplay() {
  const [boxes, setBoxes] = useState(true);
  const [compare, setCompare] = useState(false);
  const [position, setPosition] = useState(37);
  const [view, setView] = useState(fit);
  const reset = useCallback(() => {
    setBoxes(true);
    setCompare(false);
    setPosition(37);
    setView(fit);
  }, []);
  return {
    boxes,
    setBoxes,
    compare,
    setCompare,
    position,
    setPosition,
    view,
    setView,
    reset,
  };
}

type Props = {
  display: ReturnType<typeof useDisplay>;
  preview?: boolean;
  overlay?: React.ReactNode;
  name: string;
  image: HTMLImageElement;
  detections: Detection[];
  selected: string | null;
  hovered: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
};

function CompareLine({
  position,
  move,
}: {
  position: number;
  move: (value: number) => void;
}) {
  function slide(e: React.PointerEvent<HTMLDivElement>) {
    const bounds = e.currentTarget.parentElement!.getBoundingClientRect();
    move(((e.clientX - bounds.left) / bounds.width) * 100);
  }
  return (
    <>
      <span className="rv-caption">Original</span>
      <span className="rv-caption rv-analyzed">Analyzed</span>
      <div
        role="slider"
        aria-label="Comparison divider"
        aria-valuenow={position}
        aria-valuemin={0}
        aria-valuemax={100}
        className="rv-divider"
        tabIndex={0}
        style={{ left: position + "%" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          slide(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) slide(e);
        }}
        onKeyDown={(e) => {
          const steps: Record<string, number> = {
            ArrowRight: 1,
            ArrowUp: 1,
            ArrowLeft: -1,
            ArrowDown: -1,
          };
          if (e.key === "Home") move(0);
          else if (e.key === "End") move(100);
          else if (steps[e.key])
            move(position + steps[e.key] * (e.shiftKey ? 10 : 1));
          else return;
          e.stopPropagation();
          e.preventDefault();
        }}
      >
        <span>
          <ChevronsLeftRight />
        </span>
      </div>
    </>
  );
}

export function Viewer({
  display,
  preview,
  overlay,
  name,
  image,
  detections,
  selected,
  hovered,
  onSelect,
  onHover,
}: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fullButton = useRef<HTMLButtonElement>(null);
  const [full, setFull] = useState(false);
  const {
    boxes,
    setBoxes,
    compare,
    setCompare,
    position,
    setPosition,
    view,
    setView,
  } = display;
  const [{ width, height, dpr, unit }, setSize] = useState({
    width: 1,
    height: 1,
    dpr: 1,
    unit: 13,
  });
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    pan: (x: number, y: number) => View;
    moved: boolean;
  } | null>(null);
  const comparing = !preview && compare && boxes && detections.length > 0;
  const active =
    selected ?? (detections.some((d) => d.id === hovered) ? hovered : null);
  const { scale, w, h, left, top, pan } = project(view, width, height, image);
  const boundary = comparing ? (width * position) / 100 : 0;
  const xMin = Math.max(boundary, left),
    yMin = Math.max(0, top);
  const xMax = Math.min(width, left + w),
    yMax = Math.min(height, top + h);
  useLayoutEffect(() => {
    const el = stage.current!;
    function measure() {
      const rect = el.getBoundingClientRect();
      if (rect.width && rect.height)
        setSize({
          width: rect.width,
          height: rect.height,
          dpr: window.devicePixelRatio,
          unit: Math.max(13, innerWidth / 100),
        });
    }
    const resolution = matchMedia(`(resolution: ${dpr}dppx)`);
    resolution.addEventListener("change", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      resolution.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
    };
  }, [dpr]);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const pixelsX = Math.max(1, Math.round(width * dpr));
    const pixelsY = Math.max(1, Math.round(height * dpr));
    if (el.width !== pixelsX) el.width = pixelsX;
    if (el.height !== pixelsY) el.height = pixelsY;
    const ctx = el.getContext("2d")!;
    ctx.setTransform(el.width / width, 0, 0, el.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, left, top, w, h);
  }, [image, width, height, dpr, w, h, left, top]);

  async function toggleFullscreen() {
    if (document.fullscreenElement === stage.current) {
      await document.exitFullscreen();
      return;
    }
    if (full) {
      setFull(false);
      return;
    }
    try {
      await stage.current!.requestFullscreen();
    } catch {
      setFull(true);
    } // Embedded browsers may only permit an in-page overlay.
  }
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  useLayoutEffect(() => {
    if (!full) return;
    const trigger = fullButton.current;
    stage.current
      ?.querySelector<HTMLButtonElement>(".rv-exit")
      ?.focus({ preventScroll: true });
    return () => trigger?.focus({ preventScroll: true });
  }, [full]);
  function zoom(step: number) {
    setView((v) =>
      v.zoom + step <= 1 ? fit : { ...v, zoom: Math.min(5, v.zoom + step) },
    );
  }
  function key(e: KeyboardEvent) {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    switch (e.key) {
      case "Escape":
        if (full) void toggleFullscreen();
        else return;
        break;
      case "+":
      case "=":
        zoom(0.5);
        break;
      case "-":
        zoom(-0.5);
        break;
      case "0":
        setView(fit);
        break;
      case "ArrowLeft":
        setView(pan(40, 0));
        break;
      case "ArrowRight":
        setView(pan(-40, 0));
        break;
      case "ArrowUp":
        setView(pan(0, 40));
        break;
      case "ArrowDown":
        setView(pan(0, -40));
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  const tags: { x: number; y: number; width: number }[] = [];
  function detectionBox({ id, class_id, confidence, box }: Detection) {
    const [x1, y1, x2, y2] = box;
    const x = left + x1 * scale,
      y = top + y1 * scale,
      right = left + x2 * scale,
      bottom = top + y2 * scale;
    if (
      xMin >= xMax ||
      right <= xMin ||
      bottom <= yMin ||
      x >= xMax ||
      y >= yMax
    )
      return null;
    const color = colors[class_id];
    const label = labels[class_id];
    const pct = Math.round(confidence * 100) + "%";
    // CSS sizes the badge to its content. Reserve space for tabular digits,
    // the percent sign, padding and class stripe when positioning it.
    const fontSize = clamp(unit * 0.94, 12, 16);
    const titleWidth = (2.4 + 0.7 * (pct.length - 1)) * fontSize;
    const titleHeight = 2 * fontSize;
    const floor = Math.max(yMin, comparing || full ? 3.6 * unit : 0);
    const minX = Math.max(xMin, comparing ? boundary + 3 : xMin);
    const fits = xMax - minX >= titleWidth && yMax - floor >= titleHeight;
    const above = y - titleHeight >= floor;
    const beside = !above && right + titleWidth <= xMax;
    const titleX = clamp(beside ? right : x, minX, xMax - titleWidth);
    const preferredY = clamp(
      above ? y - titleHeight : y + (beside ? 1.4 : 0.2) * unit,
      floor,
      yMax - titleHeight,
    );
    const handleRadius = clamp(1.325 * unit, 16, 22);
    const titleY =
      [
        preferredY,
        y,
        bottom - titleHeight,
        bottom,
        preferredY - titleHeight,
        preferredY + titleHeight,
      ].find(
        (candidate) =>
          candidate >= floor &&
          candidate + titleHeight <= yMax &&
          (!comparing ||
            titleX >= boundary + handleRadius ||
            candidate >= height / 2 + handleRadius ||
            candidate + titleHeight <= height / 2 - handleRadius) &&
          tags.every(
            (tag) =>
              tag.x + tag.width <= titleX ||
              tag.x >= titleX + titleWidth ||
              Math.abs(tag.y - candidate) >= titleHeight,
          ),
      ) ?? preferredY;
    if (fits) tags.push({ x: titleX, y: titleY, width: titleWidth });
    const muted = active !== null && active !== id;
    return (
      <button
        key={id}
        className="rv-box"
        aria-label={label + " " + pct}
        title={label + " " + pct}
        aria-pressed={selected === id}
        style={{
          left: x,
          top: y,
          width: right - x,
          height: bottom - y,
          color,
          opacity: muted ? 0.38 : 1,
          zIndex: id === selected ? 2 : 1,
        }}
        onMouseEnter={() => onHover(id)}
        onMouseLeave={() => onHover(null)}
        onFocus={() => onHover(id)}
        onBlur={() => onHover(null)}
        onClick={() => onSelect(id === selected ? null : id)}
      >
        {fits && (
          <span
            className="rv-tag"
            style={{
              left: titleX - x,
              top: titleY - y,
              fontSize,
              borderColor: color,
            }}
          >
            {pct}
          </span>
        )}
      </button>
    );
  }
  return (
    <div className="rv-viewer">
      <div className="rv-tools">
        <FileImage />
        <strong title={name}>{name}</strong>
        {!preview && detections.length > 0 && (
          <>
            <button
              aria-pressed={comparing}
              onClick={() => {
                setCompare(!comparing);
                setBoxes(true);
              }}
            >
              <Columns2 /> Compare
            </button>
            <button
              aria-pressed={boxes}
              onClick={() => {
                setBoxes(!boxes);
                setCompare(false);
              }}
            >
              {boxes ? <Scan /> : <EyeOff />} Boxes
            </button>
          </>
        )}
        <button
          title="Full screen"
          aria-label="Full screen"
          ref={fullButton}
          onClick={toggleFullscreen}
        >
          <Maximize />
        </button>
      </div>
      <div
        className="rv-stage"
        ref={stage}
        data-full={full}
        data-zoomed={view.zoom > 1}
        tabIndex={0}
        role="group"
        aria-label={preview ? "Image preview" : "Analyzed image"}
        onKeyDown={key}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            pan,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (
            !start ||
            e.pointerId !== start.id ||
            view.zoom === 1 ||
            !e.buttons
          )
            return;
          const dx = e.clientX - start.x,
            dy = e.clientY - start.y;
          if (!start.moved && Math.hypot(dx, dy) < 4) return;
          start.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setView(start.pan(dx, dy));
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <canvas ref={canvas} aria-label={name} />
        {!preview && boxes && (
          <div
            className="rv-overlays"
            style={{
              clipPath:
                "inset(" +
                yMin +
                "px " +
                (width - xMax) +
                "px " +
                (height - yMax) +
                "px " +
                xMin +
                "px)",
            }}
          >
            {detections.map(detectionBox)}
          </div>
        )}
        {comparing && (
          <CompareLine
            position={position}
            move={(value) => setPosition(clamp(Math.round(value), 0, 100))}
          />
        )}
        {overlay}
        {full && (
          <button className="rv-exit" onClick={toggleFullscreen}>
            <Minimize />
            Exit full screen
          </button>
        )}
      </div>
      <div className="rv-tools">
        <span>
          {image.naturalWidth} × {image.naturalHeight} px
        </span>
        <button
          title="Zoom out"
          aria-label="Zoom out"
          disabled={view.zoom === 1}
          onClick={() => zoom(-0.5)}
        >
          <Minus />
        </button>
        <b>{view.zoom * 100}%</b>
        <button
          title="Zoom in"
          aria-label="Zoom in"
          disabled={view.zoom === 5}
          onClick={() => zoom(0.5)}
        >
          <Plus />
        </button>
        <button onClick={() => setView(fit)}>
          <Maximize />
          Fit
        </button>
      </div>
    </div>
  );
}
