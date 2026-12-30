import { FileText, Film, Table2 } from "lucide-react";
import { ExportDialog } from "../image/Export";
import { jobs } from "./api";
import type { Job } from "./types";

const formats = [
  ["MP4", "Annotated video", Film],
  ["CSV", "Frame detections", Table2],
  ["PDF", "Analysis report", FileText],
] as const;

export async function prepare(
  job: Job,
  format: (typeof formats)[number][0],
  signal: AbortSignal,
) {
  const base = jobs + "/" + job.id + "/export/";
  const token = crypto.randomUUID();
  const cancel = () => {
    void fetch(base + token, { method: "DELETE", keepalive: true }).catch(
      () => {},
    );
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const ext = format.toLowerCase();
    const kind = format === "PDF" ? "example" : ext;
    const response = await fetch(base + kind + "?token=" + token, {
      method: "POST",
      signal,
    });
    const mime = { MP4: "video/mp4", CSV: "text/csv", PDF: "image/jpeg" }[
      format
    ];
    if (!response.ok || !response.headers.get("content-type")?.startsWith(mime))
      throw Error("Could not export");
    const blob = await response.blob();
    if (!blob.size) throw Error("Empty export");
    const output =
      format === "PDF"
        ? await (
            await import("./report")
          ).report(job, blob, Number(response.headers.get("X-Frame")))
        : blob;
    signal.throwIfAborted();
    const stem = job.video.name
      .replace(/\.[^.]*$/, "")
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .slice(0, 80);
    return new File(
      [output],
      "RoadVision-" + (stem || "video") + "_analyzed." + ext,
      { type: output.type },
    );
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function Export({ job }: { job: Job }) {
  const { video } = job;
  return (
    <ExportDialog
      formats={formats}
      description={"Choose an output for " + video.name + "."}
      scope={
        `Full video · All classes · ${video.width} × ${video.height}. Playback filters do not affect exports.` +
        (video.audio_warning ? " " + video.audio_warning : "")
      }
      prepare={(format, signal) => prepare(job, format, signal)}
    />
  );
}
