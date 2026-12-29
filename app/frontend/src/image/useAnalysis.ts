import { useEffect, useRef, useState } from "react";
import { analyze, decode, InputError, type Source } from "./api";
import { defaults, samples, type Analysis, type Settings } from "./types";

export function useAnalysis(
  sampleId: string | null,
  ready: boolean,
  saved?: import("../history/api").SavedImage,
) {
  const [source, setSource] = useState<Source | undefined>(saved?.source);
  const [result, setResult] = useState<Analysis | undefined>(saved?.result);
  const [settings, setSettings] = useState<Settings>(
    saved?.result.config ?? defaults,
  );
  const [inputError, setInputError] = useState<InputError>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const current = useRef<AbortController | null>(null);
  const sending = useRef(false);
  async function choose(input: File[] | (typeof samples)[number]) {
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
      setResult(undefined);
      setError("");
      setSource(decoded);
    } catch (e) {
      if (signal.aborted) return;
      const problem =
        e instanceof InputError
          ? e
          : new InputError("Image unavailable", "Please choose another image.");
      setInputError(
        new InputError(
          problem.title,
          (name ? "“" + name + "” — " : "") + problem.message,
        ),
      );
    } finally {
      if (!signal.aborted) setDecoding(false);
    }
  }
  useEffect(() => {
    const sample = samples.find((item) => item.id === sampleId);
    if (saved) current.current = new AbortController();
    else if (sample) void choose(sample);
    // A submitted analysis belongs to the session even after navigation.
    return () => {
      if (!sending.current) current.current?.abort();
    };
  }, [sampleId, saved]);

  async function run(next: Settings = settings) {
    const signal = current.current?.signal;
    if (
      !source ||
      !ready ||
      sending.current ||
      !signal ||
      signal.aborted ||
      decoding
    )
      return;
    sending.current = true;
    setSettings(next);
    setPending(true);
    setError("");
    try {
      const analysis = await analyze(source, next, signal);
      window.dispatchEvent(new Event("roadvision:image-saved"));
      if (!signal.aborted) setResult(analysis);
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
