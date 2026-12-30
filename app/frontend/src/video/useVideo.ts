import { useEffect, useRef, useState } from "react";
import { defaults, type Settings } from "../image/types";
import { jobs, release, upload, watch } from "./api";
import type { Job, Video } from "./types";

type Session = {
  source?: Video;
  settings: Settings;
  job?: Job;
  previous?: Job;
  active?: string;
  error?: string;
};
const key = "roadvision.video";
function read(): Session {
  const saved = sessionStorage.getItem(key);
  return saved ? JSON.parse(saved) : { settings: defaults };
}

export function useVideo() {
  const [state, set] = useState(read);
  const { source, job, previous, settings, active } = state;
  const [sending, send] = useState(false);
  // Block repeated clicks before React commits the active job ID.
  const submitting = useRef(false);
  const [lost, disconnect] = useState(false);
  const [cancelling, cancelPending] = useState(false);
  const [transfer, show] = useState<{
    name: string;
    size: number;
    fraction: number;
  }>();
  const [invalid, fail] = useState("");
  const controller = useRef<AbortController | null>(null);
  const [attempt, refresh] = useState(0);
  // A browser tab can outlive its server session or a deletion in another tab.
  useEffect(() => {
    if (!job || job.status !== "completed" || active) return;
    const control = new AbortController();
    const check = () =>
      fetch(jobs + "/" + job.id, { signal: control.signal, cache: "no-store" })
        .then((res) => {
          if (res.status === 404 && !control.signal.aborted)
            set((s) => (s.job?.id === job.id ? { settings: s.settings } : s));
        })
        .catch(() => {});
    void check();
    window.addEventListener("focus", check);
    return () => {
      control.abort();
      window.removeEventListener("focus", check);
    };
  }, [job, active]);
  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(state));
  }, [state]);
  useEffect(() => {
    if (!active || sending) return;
    return watch(
      active,
      (next) => {
        const finished = ["completed", "cancelled", "failed"].includes(
          next.status,
        );
        set((s) =>
          s.active !== next.id
            ? s
            : {
                ...s,
                job: next,
                active: finished ? undefined : s.active,
                previous: next.status === "completed" ? undefined : s.previous,
              },
        );
      },
      disconnect,
      () => {
        disconnect(false);
        set((s) =>
          s.active !== active
            ? s
            : {
                ...s,
                active: undefined,
                job: undefined,
                error:
                  "This job is no longer available. Retry if the source is still available, or choose the video again.",
              },
        );
      },
    );
  }, [active, sending, attempt]);

  function clear() {
    if (active) return;
    if (source && !previous && job?.status !== "completed") release(source.id);
    set({ settings });
    fail("");
  }
  function openSaved(result: Job) {
    if (
      active ||
      sending ||
      controller.current ||
      result.status !== "completed"
    )
      return false;
    if (
      source &&
      source.id !== result.video.id &&
      !previous &&
      job?.status !== "completed"
    )
      release(source.id);
    fail("");
    disconnect(false);
    set({ source: result.video, job: result, settings: result.config });
    return true;
  }

  async function choose(files: FileList) {
    if (active || controller.current || !files.length) return;
    const file = files[0];
    fail("");
    if (files.length !== 1) return fail("Choose one video at a time.");
    if (!file.size || !/[.](mp4|webm|mov)$/i.test(file.name))
      return fail(file.name + " — Choose a non-empty MP4, MOV or WebM file.");
    const control = (controller.current = new AbortController());
    show({ name: file.name, size: file.size, fraction: 0 });
    try {
      const video = await upload(file, control.signal, (fraction) =>
        show((t) => t && { ...t, fraction }),
      );
      if (!control.signal.aborted) {
        if (source && !previous && job?.status !== "completed")
          release(source.id);
        set({ settings, source: video });
      }
    } catch (e) {
      if (!control.signal.aborted)
        fail(file.name + " — " + (e as Error).message);
    } finally {
      controller.current = null;
      show(undefined);
    }
  }

  async function run({ conf, iou }: Settings, saved?: Job) {
    const source = saved?.video ?? state.source;
    if (active || !source || submitting.current || controller.current) return;
    const id = crypto.randomUUID();
    submitting.current = true;
    send(true);
    disconnect(false);
    fail("");
    set({
      source,
      settings: { conf, iou },
      active: id,
      previous: saved ?? (job?.status === "completed" ? job : previous),
    });
    try {
      const res = await fetch(jobs, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, video_id: source.id, conf, iou }),
        signal: AbortSignal.timeout(8000),
      });
      if (
        (res.status >= 400 && res.status < 500) ||
        [503, 507].includes(res.status)
      ) {
        const body = await res.json();
        set((s) => ({
          ...s,
          active: undefined,
          error:
            typeof body.detail === "string"
              ? body.detail
              : "Unable to start analysis. Check your video and settings.",
        }));
      } else if (!res.ok) disconnect(true);
    } catch {
      disconnect(true);
    } finally {
      submitting.current = false;
      send(false);
    }
  }
  async function cancel() {
    if (!active || cancelling) return;
    cancelPending(true);
    try {
      const res = await fetch(jobs + "/" + active + "/cancel", {
        method: "POST",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) disconnect(true);
    } catch {
      disconnect(true);
    } finally {
      cancelPending(false);
      refresh((n) => n + 1);
    }
  }
  return {
    ...state,
    invalid,
    transfer,
    choose,
    openSaved,
    clear,
    run,
    cancel,
    lost,
    cancelling,
    sending,
    forget: (id?: string) =>
      set((s) => {
        const removed = (j?: Job) =>
          j?.status === "completed" && (!id || j.id === id);
        if (removed(s.job)) return { settings: s.settings };
        if (removed(s.previous)) return { ...s, previous: undefined };
        return s;
      }),
    abort: () => controller.current?.abort(),
    change: (settings: Settings) => set((s) => ({ ...s, settings })),
    restore: () => {
      if (previous)
        set({
          source,
          job: previous,
          settings: { conf: previous.config.conf, iou: previous.config.iou },
        });
    },
  };
}
