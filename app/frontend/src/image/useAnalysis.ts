import { useCallback, useEffect, useRef, useState } from "react";
import { analyze, decode, InputError, type Source } from "./api";
import { useDisplay } from "./Viewer";
import { loadImage, root, type Detail, type SavedImage } from "../history/api";
import {
  defaults,
  labels,
  samples,
  type Analysis,
  type Settings,
} from "./types";

const key = "roadvision.image";
type Session = { id?: string; settings: Settings; enabled?: boolean[] };

function read(): Session {
  return (
    JSON.parse(sessionStorage.getItem(key) ?? "null") ?? { settings: defaults }
  );
}

export function useAnalysis(ready: boolean, saved?: SavedImage) {
  const [initial] = useState<Session>(() =>
    saved ? { settings: saved.result.config } : read(),
  );
  const [restoreId, restore] = useState(initial.id);
  const [selected, setSelected] = useState<string | null>(null);
  const [enabled, filter] = useState(initial.enabled ?? labels.map(() => true));
  const display = useDisplay();
  const resetDisplay = display.reset;
  const [source, setSource] = useState<Source | undefined>(saved?.source);
  const [result, setResult] = useState<Analysis | undefined>(saved?.result);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [inputError, setInputError] = useState<InputError>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const current = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const resetView = useCallback(() => {
    setSelected(null);
    filter(labels.map(() => true));
    resetDisplay();
  }, [resetDisplay]);

  const clear = useCallback(() => {
    current.current?.abort();
    current.current = null;
    sending.current = false;
    restore(undefined);
    setSource(undefined);
    setResult(undefined);
    setPending(false);
    setDecoding(false);
    setError("");
    setInputError(undefined);
    resetView();
  }, [resetView]);

  const choose = useCallback(
    async (input: File[] | (typeof samples)[number]) => {
      restore(undefined);
      current.current?.abort();
      const controller = new AbortController();
      current.current = controller;
      const { signal } = controller;
      sending.current = false;
      setPending(false);
      setDecoding(true);
      setInputError(undefined);
      let name = "";
      try {
        let file: File;
        if (Array.isArray(input)) {
          if (input.length !== 1)
            throw new InputError(
              "Choose one image",
              "Received " +
                input.length +
                " files. Drop one JPG, PNG or WebP at a time.",
            );
          file = input[0];
          name = file.name;
        } else {
          name = input.id + ".png";
          const response = await fetch(input.src, { signal });
          if (!response.ok) throw Error();
          file = new File([await response.blob()], name, { type: "image/png" });
        }
        const decoded = await decode(file);
        if (signal.aborted) return;
        resetView();
        setResult(undefined);
        setError("");
        setSource(decoded);
      } catch (e) {
        if (signal.aborted) return;
        const problem =
          e instanceof InputError
            ? e
            : new InputError(
                "Image unavailable",
                "Please choose another image.",
              );
        setInputError(
          new InputError(
            problem.title,
            (name ? "“" + name + "” — " : "") + problem.message,
          ),
        );
      } finally {
        if (!signal.aborted) setDecoding(false);
      }
    },
    [resetView],
  );

  const id = result?.id ?? restoreId;
  useEffect(() => {
    if (!saved)
      sessionStorage.setItem(key, JSON.stringify({ id, settings, enabled }));
  }, [saved, id, settings, enabled]);

  // Only restore completed results. A reload must never resubmit inference.
  useEffect(() => {
    if (saved) current.current = new AbortController();
    if (!restoreId || current.current) return;
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    async function resume() {
      const response = await fetch(root + "/" + restoreId, {
        signal,
        cache: "no-store",
      });
      if (signal.aborted) return;
      if (response.status === 404) return clear();
      if (!response.ok) throw Error();
      const detail: Detail = await response.json();
      if (signal.aborted) return;
      if (detail.kind !== "image" || !detail.available) return clear();
      const loaded = await loadImage(detail, signal);
      if (signal.aborted) return;
      setSource(loaded.source);
      setResult(loaded.result);
      restore(undefined);
    }
    resume().catch(() => {
      if (!signal.aborted)
        setInputError(
          new InputError(
            "Could not restore image",
            "Reload the page to retry or choose another image.",
          ),
        );
    });
  }, [saved, restoreId, clear]);

  useEffect(() => {
    if (!result || saved || pending) return;
    const controller = new AbortController();
    const check = async () => {
      const res = await fetch(root + "/" + result.id, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!controller.signal.aborted && res.status === 404) clear();
    };
    const focus = () => void check().catch(() => {});
    window.addEventListener("focus", focus);
    return () => {
      controller.abort();
      window.removeEventListener("focus", focus);
    };
  }, [result, saved, pending, clear]);

  function openSaved(review: SavedImage) {
    if (sending.current || pending || decoding) return false;
    clear();
    current.current = new AbortController();
    setSource(review.source);
    setResult(review.result);
    setSettings(review.result.config);
    return true;
  }

  async function run(next: Settings = settings, review?: SavedImage) {
    if (!ready || sending.current || decoding) return;
    if (review && !openSaved(review)) return;
    const input = review?.source ?? source;
    const signal = current.current?.signal;
    if (!input || !signal || signal.aborted) return;
    sending.current = true;
    setSettings(next);
    setPending(true);
    setError("");
    try {
      const analysis = await analyze(input, next, signal);
      window.dispatchEvent(new Event("roadvision:image-saved"));
      if (!signal.aborted) {
        resetDisplay();
        setResult(analysis);
      }
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof Error &&
            !(e instanceof TypeError || e instanceof SyntaxError)
            ? e.message
            : "Analysis interrupted. Your image is still available.",
        );
    } finally {
      if (!signal.aborted) {
        sending.current = false;
        setPending(false);
      }
    }
  }
  return {
    display,
    enabled,
    filter,
    selected,
    setSelected,
    clear,
    openSaved,
    forget: (deleted?: string) => {
      if (!id || (deleted && id !== deleted)) return;
      if (pending) setResult(undefined);
      else clear();
    },
    source,
    result,
    settings,
    setSettings,
    inputError,
    error,
    pending,
    decoding,
    choose,
    run,
  };
}
