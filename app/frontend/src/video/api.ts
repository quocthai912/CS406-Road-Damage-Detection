import type { Job, Video } from "./types";

export const root = "/api/video";
export const jobs = root + "/jobs";

export function release(id: string) {
  void fetch(root + "/" + id, { method: "DELETE", keepalive: true }).catch(
    () => {
      /* Server also expires abandoned uploads. */
    },
  );
}

export function upload(
  file: File,
  signal: AbortSignal,
  progress: (fraction: number) => void,
) {
  return new Promise<Video>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const id = crypto.randomUUID();
    xhr.open("POST", root + "/upload?id=" + id);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(e.loaded / e.total);
    };
    const cancel = () => {
      xhr.abort();
      release(id);
    };
    signal.addEventListener("abort", cancel, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", cancel);
    xhr.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    xhr.onerror = () =>
      reject(Error("Upload interrupted. Check the connection and try again."));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.id)
        resolve(xhr.response);
      else
        reject(
          Error(
            typeof xhr.response?.detail === "string"
              ? xhr.response.detail
              : "The local service could not open this video. Try again.",
          ),
        );
    };
    const data = new FormData();
    data.append("file", file);
    xhr.send(data);
  });
}

// Reconcile with the original ID after a lost response. Never repeat a POST.
export function watch(
  id: string,
  update: (job: Job) => void,
  connection: (lost: boolean) => void,
  missing: () => void,
) {
  let events: EventSource | undefined;
  let timer: number;
  const controller = new AbortController();
  const url = jobs + "/" + id;
  function reconnect() {
    if (controller.signal.aborted) return;
    events?.close();
    connection(true);
    clearTimeout(timer);
    timer = window.setTimeout(check, 1500);
  }
  function receive(job: Job) {
    if (job.id !== id) throw Error("Unexpected job");
    connection(false);
    update(job);
    return ["completed", "failed", "cancelled"].includes(job.status);
  }
  async function check() {
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      });
      if (response.status === 404) {
        missing();
        return;
      }
      if (!response.ok) throw Error();
      const job = await response.json();
      if (controller.signal.aborted || receive(job)) return;
      if (!window.EventSource) {
        timer = window.setTimeout(check, 750);
        return;
      }
      events = new EventSource(url + "/events");
      events.onerror = reconnect;
      // A stalled network can leave EventSource open without delivering progress.
      timer = window.setTimeout(reconnect, 6000);
      events.onmessage = (e) => {
        try {
          clearTimeout(timer);
          if (receive(JSON.parse(e.data))) events?.close();
          else timer = window.setTimeout(reconnect, 6000);
        } catch {
          reconnect();
        }
      };
    } catch {
      reconnect();
    }
  }
  void check();
  return () => {
    controller.abort();
    events?.close();
    clearTimeout(timer);
  };
}
