import { colors, labels, type Analysis, type Detection } from "./types";

export type ExportData = {
  image: HTMLImageElement;
  result: Analysis;
  detections: Detection[];
};
export type Format = "PNG" | "CSV" | "PDF";

function csv(detections: Detection[]) {
  // IDs and labels come from the model contract, never an uploaded filename.
  const rows = detections.map((d) =>
    [d.id, d.class_id, d.class_name, d.confidence, ...d.box].join(","),
  );
  return [
    "detection_id,class_id,class_name,confidence,x1,y1,x2,y2",
    ...rows,
    "",
  ].join("\r\n");
}

function annotated({ image, detections }: ExportData, scale: number) {
  const canvas = document.createElement("canvas");
  const w = (canvas.width = Math.max(
    1,
    Math.round(image.naturalWidth * scale),
  ));
  const h = (canvas.height = Math.max(
    1,
    Math.round(image.naturalHeight * scale),
  ));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  ctx.drawImage(image, 0, 0, w, h);
  const size = Math.min(w / 15, h / 4, Math.max(13, w / 63));
  const thickness = Math.max(1, size * 0.18);
  ctx.lineWidth = thickness;
  ctx.font = "700 " + size + "px Inter";
  ctx.textBaseline = "middle";
  const positions = detections.map((d) => {
    const [x, y, x2, y2] = d.box.map(
      (p, i) => p * (i % 2 ? h / image.naturalHeight : w / image.naturalWidth),
    );
    const color = colors[d.class_id];
    ctx.strokeStyle = color;
    ctx.strokeRect(x, y, x2 - x, y2 - y);
    return {
      x,
      y,
      y2,
      color,
      text: labels[d.class_id] + "  " + (d.confidence * 100).toFixed(1) + "%",
    };
  });
  const line = 1.65 * size;
  const placed: { left: number; top: number; width: number }[] = [];
  for (const { x, y, y2, color, text } of positions) {
    const width = Math.min(w, ctx.measureText(text).width + 1.2 * size);
    const left = Math.min(w - width, x);
    const candidates = [
      y - line - thickness,
      y + thickness,
      y2 + thickness,
      y2 - line - thickness,
    ].map((p) => Math.max(0, Math.min(h - line, p)));
    const top =
      candidates.find((t) =>
        placed.every(
          (r) =>
            r.left >= left + width ||
            r.left + r.width <= left ||
            Math.abs(r.top - t) >= line,
        ),
      ) ?? candidates[0];
    placed.push({ left, top, width });
    ctx.fillStyle = "#051637";
    ctx.fillRect(left, top, width, line);
    ctx.fillStyle = color;
    ctx.fillRect(left, top, thickness, line);
    ctx.fillStyle = "white";
    ctx.fillText(text, left + 0.65 * size, top + line / 2, width - 1.2 * size);
  }
  return canvas;
}

export async function createFile(format: Format, data: ExportData) {
  const stem = data.result.image.name
    .replace(/\.[^.]*$/, "")
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .slice(0, 80);
  const name = "RoadVision-" + (stem || "image") + "." + format.toLowerCase();
  if (format === "CSV")
    return new File([csv(data.detections)], name, {
      type: "text/csv;charset=utf-8",
    });
  await document.fonts.load("700 16px Inter");
  const scale =
    format === "PNG"
      ? 1
      : Math.min(
          1,
          1800 / Math.max(data.image.naturalWidth, data.image.naturalHeight),
        );
  const canvas = annotated(data, scale);
  try {
    const blob =
      format === "PDF"
        ? await (await import("./report")).report(data, canvas)
        : await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/png"),
          );
    if (!blob?.size) throw Error("Empty file");
    return new File([blob], name, { type: blob.type });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function download(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give the browser a chance to read the Blob before revoking its URL.
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}
