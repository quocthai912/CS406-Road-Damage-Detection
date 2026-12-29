import { useEffect, useState } from "react";
import type { Frame, Timeline } from "./types";
import { frameIndex } from "./timeline";

const pageSize = 120;

async function metadata<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!res.ok) throw new Error("Video metadata unavailable.");
  return res.json();
}

export function useFrames(
  source: string,
  job: string | undefined,
  time: number,
  locked: boolean,
) {
  const path = "/api/video/" + (job ? "jobs/" + job : source);
  const [timeline, setTimeline] = useState<Timeline>();
  const [pages, setPages] = useState<Map<number, Frame[]>>(() => new Map());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const index = timeline ? frameIndex(timeline.timestamps, time) : 0;
  const start = index - (index % pageSize);

  useEffect(() => {
    if (locked || timeline) return;
    const request = new AbortController();
    metadata<Timeline>(path + "/timeline", request.signal)
      .then((data) => {
        if (!data.timestamps.length) throw new Error("Missing timestamps.");
        if (!request.signal.aborted) setTimeline(data);
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [locked, path, attempt, timeline]);

  // Fetch the active page first, then prefetch ahead. Discard distant pages
  // so long videos never accumulate the entire detection set in the browser.
  useEffect(() => {
    if (!job || !timeline || failed) return;
    const request = new AbortController();
    async function load() {
      for (const offset of [start, start + pageSize]) {
        if (offset >= timeline!.timestamps.length || pages.has(offset))
          continue;
        const frames = await metadata<Frame[]>(
          path + "/frames?start=" + offset + "&limit=" + pageSize,
          request.signal,
        );
        if (request.signal.aborted) return;
        if (
          frames.length !==
          Math.min(pageSize, timeline!.timestamps.length - offset)
        )
          throw new Error("Incomplete frame data.");
        setPages((old) => {
          const next = new Map(old);
          for (const key of next.keys())
            if (Math.abs(key - start) > pageSize) next.delete(key);
          return next.set(offset, frames);
        });
        return;
      }
    }
    load().catch(() => {
      if (!request.signal.aborted) setFailed(true);
    });
    return () => request.abort();
  }, [path, pages, start, job, failed, timeline]);

  return {
    timeline,
    index,
    frame: pages.get(start)?.[index - start],
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}
