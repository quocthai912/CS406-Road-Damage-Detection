import type { Timeline } from "./types";

export function clock(seconds: number) {
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return (
    (seconds >= 3600 ? two(seconds / 3600) + ":" : "") +
    two((seconds / 60) % 60) +
    ":" +
    two(seconds % 60)
  );
}

// The displayed frame is the last presentation timestamp at or before mediaTime.
// Tolerate conversion from the browser's microsecond timebase.
export function frameIndex(pts: number[], seconds: number) {
  let left = 0,
    right = pts.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (pts[mid] <= seconds + 0.000001) left = mid + 1;
    else right = mid;
  }
  return Math.max(0, left - 1);
}

export function markerRuns(
  { timestamps, markers }: Timeline,
  duration: number,
) {
  const runs: [number, number][] = [];
  for (const i of markers) {
    const end = timestamps[i + 1] ?? duration;
    const last = runs.at(-1);
    if (last && last[1] === timestamps[i]) last[1] = end;
    else runs.push([timestamps[i], end]);
  }
  return runs;
}
