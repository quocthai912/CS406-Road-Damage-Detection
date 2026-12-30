import { useEffect, useState } from "react";
type ResponseData = {
  state: "ready" | "loading" | "error";
  model: string;
  classes: number;
  input_size: number;
  device: string | null;
};

export function useModel() {
  const [data, setData] = useState<ResponseData>();
  const [offline, setOffline] = useState(false);
  const [attempt, retry] = useState(0);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let timer: number;
    const controller = new AbortController();
    async function refresh(post = false) {
      let delay = 4000;
      try {
        const res = await fetch("/api/model/" + (post ? "retry" : "status"), {
          method: post ? "POST" : "GET",
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(4500),
          ]),
        });
        if (!res.ok) throw Error();
        const next: ResponseData = await res.json();
        if (
          !["ready", "loading", "error"].includes(next.state) ||
          !next.model ||
          !next.classes ||
          !next.input_size ||
          (next.state === "ready" && !next.device)
        )
          throw Error();
        setData(next);
        setOffline(false);
        if (next.state === "loading") delay = 750;
      } catch {
        if (controller.signal.aborted) return;
        setOffline(true);
      }
      setPending(false);
      timer = window.setTimeout(() => refresh(), delay);
    }
    refresh(attempt > 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt]);
  return {
    data,
    state: offline ? ("offline" as const) : (data?.state ?? "loading"),
    pending,
    retry: () => {
      setPending(true);
      retry((n) => n + 1);
    },
  };
}
