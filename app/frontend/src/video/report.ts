import { reportPage } from "../image/report";
import { colors, labels } from "../image/types";
import type { Job } from "./types";

export async function report(job: Job, example: Blob, frame: number) {
  const { video, config, stats } = job;
  if (!stats) throw Error("Analysis unavailable");
  const { pdf, text, rule, ink, muted, primary } = await reportPage(
    "video",
    video.name,
  );
  text(
    video.width + " × " + video.height + " px",
    559,
    98,
    10,
    true,
    muted,
    true,
  );
  text(
    new Date(job.created_at).toISOString().replace("T", " ").slice(0, 19) +
      " UTC",
    36,
    118,
    9,
    false,
    muted,
  );
  text(
    `${video.duration.toFixed(3)} s    /    ${video.fps.toFixed(2)} avg. fps    /    ${job.processed} frames`,
    559,
    118,
    9,
    false,
    muted,
    true,
  );
  text(
    job.model + "   /   " + config.imgsz + " × " + config.imgsz + " px",
    36,
    149,
    11,
    true,
  );
  text(job.device, 559, 149, 9, false, muted, true);
  text(
    `Confidence threshold  ${(config.conf * 100).toFixed(2)}%     /     IoU threshold  ${config.iou.toFixed(2)}`,
    36,
    168,
    10,
    false,
    muted,
  );
  const metrics = [
    ["Total detections", String(stats.total_detections)],
    ["Frames with detections", String(stats.frames_with_detections)],
    [
      "Avg. confidence",
      stats.average_confidence == null
        ? "—"
        : (100 * stats.average_confidence).toFixed(2) + "%",
    ],
    ["Processing time", job.elapsed.toFixed(2) + " s"],
  ];
  pdf.setFillColor("#edf2ff").roundedRect(36, 188, 523, 64, 8, 8, "F");
  metrics.forEach(([label, value], i) => {
    text(label, 50 + i * 130, 209, 9, false, muted);
    text(value, 50 + i * 130, 235, 15, true, primary);
  });

  const jpeg = new Uint8Array(await example.arrayBuffer());
  const image = pdf.getImageProperties(jpeg);
  const ratio = Math.min(523 / image.width, 235 / image.height);
  const w = ratio * image.width,
    h = ratio * image.height;
  pdf.setFillColor("#f4f7fc").rect(36, 270, 523, 235, "F");
  pdf.addImage(jpeg, "JPEG", (595 - w) / 2, 270 + (235 - h) / 2, w, h);
  text("Frame " + frame + " of " + job.processed, 36, 521, 9, false, muted);
  text("All classes included", 559, 521, 9, false, muted, true);

  pdf.setFillColor(ink).rect(36, 540, 523, 24, "F");
  text("Damage class", 48, 556, 9, true, "#ffffff");
  text("Frames", 547, 556, 9, true, "#ffffff", true);
  labels.forEach((label, i) => {
    const y = 581 + i * 25;
    pdf.setFillColor(colors[i]).circle(52, y - 3, 3, "F");
    text(label, 64, y, 10, true);
    const count = stats.class_frames[i];
    if (count)
      pdf
        .setFillColor(colors[i])
        .rect(260, y - 6, (210 * count) / job.processed, 5, "F");
    text(String(count), 547, y, 10, true, ink, true);
    rule(y + 8);
  });
  text("How to read these counts", 36, 722, 10, true);
  text(
    "Every box counts as one detection. The same damage can appear in multiple frames.",
    36,
    741,
    10,
    false,
    muted,
  );
  text(
    "Each class counts once per frame. A single frame can contribute to several classes.",
    36,
    758,
    10,
    false,
    muted,
  );
  rule(790);
  text("Analysis ID   " + job.id, 36, 808, 8, false, muted);
  text("Page 1 of 1", 559, 808, 8, true, muted, true);
  return pdf.output("blob");
}
