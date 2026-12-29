import { useLayoutEffect, useRef, useState } from "react";
import { clamp } from "../image/geometry";
import { clock, markerRuns } from "./timeline";
import type { Timeline } from "./types";

function Markers({ data, duration }: { data: Timeline; duration: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const segments = markerRuns(data, duration);
    function draw() {
      canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#7da6ff";
      for (const [start, end] of segments) {
        const scale = canvas.width / duration;
        ctx.fillRect(
          start * scale,
          0,
          Math.max(1, (end - start) * scale),
          canvas.height,
        );
      }
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [data, duration]);
  return (
    <canvas
      className="vp-markers"
      height={6}
      ref={ref}
      aria-label="Frames with detections"
    />
  );
}

export function SeekBar({
  time,
  duration,
  timeline,
  seek,
  url,
}: {
  time: number;
  duration: number;
  timeline?: Timeline;
  seek: (t: number) => void;
  url: string;
}) {
  const [hover, setHover] = useState<number>();
  const preview = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    if (hover === undefined) return;
    const raf = requestAnimationFrame(() => {
      if (preview.current) preview.current.currentTime = duration * hover;
    });
    return () => cancelAnimationFrame(raf);
  }, [hover, duration]);
  const percent = clamp((time / duration) * 100, 0, 100) + "%";
  return (
    <div className="vp-seek">
      {!!timeline?.markers.length && (
        <Markers data={timeline} duration={duration} />
      )}
      <input
        aria-label="Seek"
        type="range"
        min={0}
        max={duration}
        step="any"
        value={time}
        aria-valuetext={clock(time)}
        style={{
          background:
            "linear-gradient(to right,var(--blue) " +
            percent +
            ",#dce4f4 " +
            percent +
            ")",
        }}
        onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHover(clamp((e.clientX - rect.left) / rect.width, 0, 1));
        }}
        onPointerLeave={() => setHover(undefined)}
        onPointerCancel={() => setHover(undefined)}
      />
      {hover !== undefined && (
        <div
          className="vp-preview"
          style={{ left: "clamp(76px," + hover * 100 + "%,100% - 76px)" }}
        >
          <video ref={preview} src={url} muted playsInline preload="auto" />
          {clock(hover * duration)}
        </div>
      )}
    </div>
  );
}
