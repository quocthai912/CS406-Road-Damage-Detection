import { jsPDF } from "jspdf";
import type { ExportData } from "./exportFile";
import { colors, labels } from "./types";

async function addInter(doc: jsPDF, style: "normal" | "bold") {
  const name = style === "bold" ? "Inter_700Bold.ttf" : "Inter_400Regular.ttf";
  const response = await fetch("/fonts/inter/" + name);
  if (!response.ok) throw Error("Report font unavailable");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  doc.addFileToVFS(name, btoa(binary));
  doc.addFont(name, "Inter", style);
}

export async function reportPage(kind: "image" | "video", name: string) {
  const pdf = new jsPDF({
    unit: "pt",
    format: "a4",
    compress: true,
    putOnlyUsedFonts: true,
  });
  const logo = new Image();
  logo.src = "/horizontal-light.svg";
  await Promise.all([
    logo.decode(),
    addInter(pdf, "normal"),
    addInter(pdf, "bold"),
  ]);
  const mark = document.createElement("canvas");
  mark.width = 500;
  mark.height = 120;
  mark.getContext("2d")!.drawImage(logo, 0, 0, 500, 120);
  pdf.setProperties({
    title: "RoadVision " + kind + " analysis",
    author: "RoadVision",
  });
  const ink = "#051637",
    muted = "#51617c",
    primary = "#103dfa";
  const text = (
    value: string,
    x: number,
    y: number,
    size = 10,
    bold = false,
    color = ink,
    right = false,
  ) => {
    pdf
      .setFont("Inter", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(color);
    pdf.text(value, x, y, { align: right ? "right" : "left" });
  };
  const rule = (y: number) => pdf.setDrawColor("#dce3ee").line(36, y, 559, y);
  function header() {
    pdf.addImage(mark, "PNG", 36, 27, 125, 30, "logo");
    text(kind.toUpperCase() + " ANALYSIS", 559, 45, 10, true, primary, true);
    rule(69);
  }
  header();
  pdf.setFont("Inter", "bold").setFontSize(11);
  let filename = name.replace(/[\r\n\t]/g, " ");
  if (pdf.getTextWidth(filename) > 390) {
    const end = filename.slice(-15);
    let start = filename.slice(0, -15);
    while (start.length && pdf.getTextWidth(start + "…" + end) > 390)
      start = start.slice(0, -1);
    filename = start + "…" + end;
  }
  text(filename, 36, 98, 11, true);
  return { pdf, text, rule, header, muted, ink, primary };
}

export async function report(
  { result, detections }: ExportData,
  canvas: HTMLCanvasElement,
) {
  const { config, image } = result;
  const { pdf, text, rule, header, muted, ink, primary } = await reportPage(
    "image",
    image.name,
  );
  text(
    image.width + " × " + image.height + " px",
    559,
    98,
    10,
    true,
    muted,
    true,
  );
  text(
    new Date(result.created_at).toISOString().replace("T", " ").slice(0, 19) +
      " UTC",
    36,
    118,
    9,
    false,
    muted,
  );
  text(
    result.model + "   /   " + config.imgsz + " × " + config.imgsz + " px",
    36,
    149,
    11,
    true,
  );
  text(result.device, 559, 149, 9, false, muted, true);
  text(
    "Confidence threshold  " +
      (100 * config.conf).toFixed(2) +
      "%     /     IoU threshold  " +
      config.iou.toFixed(2),
    36,
    168,
    10,
    false,
    muted,
  );
  const n = detections.length;
  const average = n
    ? (
        (100 * detections.reduce((sum, d) => sum + d.confidence, 0)) /
        n
      ).toFixed(2) + "%"
    : "—";
  const metrics = [
    ["Visible detections", n + " of " + result.detections.length],
    ["Avg. confidence", average],
    ["Inference", result.inference_ms.toFixed(2) + " ms"],
    ["Total processing", result.total_ms.toFixed(2) + " ms"],
  ];
  pdf.setFillColor("#edf2ff").roundedRect(36, 188, 523, 64, 8, 8, "F");
  metrics.forEach(([label, value], i) => {
    text(label, 50 + i * 130, 209, 9, false, muted);
    text(value, 50 + i * 130, 235, 15, true, primary);
  });
  const s = Math.min(523 / canvas.width, 294 / canvas.height);
  const w = s * canvas.width,
    h = s * canvas.height;
  pdf.setFillColor("#f4f7fc").rect(36, 270, 523, 294, "F");
  pdf.addImage(
    canvas.toDataURL("image/jpeg", 0.95),
    "JPEG",
    (595 - w) / 2,
    270 + (294 - h) / 2,
    w,
    h,
  );
  function table(y: number) {
    text("Detections", 36, y, 14, true);
    text("Original image coordinates (px)", 559, y, 9, false, muted, true);
    pdf.setFillColor(ink).rect(36, y + 13, 523, 24, "F");
    text("ID", 44, y + 29, 9, true, "#ffffff");
    text("Class", 98, y + 29, 9, true, "#ffffff");
    ["Confidence", "x1", "y1", "x2", "y2"].forEach((label, i) =>
      text(label, 294 + i * 64, y + 29, 9, true, "#ffffff", true),
    );
    return y + 54;
  }
  let y = table(593);
  if (!n)
    text(
      result.detections.length
        ? "All detections are hidden by filters."
        : "No detections met the current thresholds.",
      36,
      y + 6,
      10,
      false,
      muted,
    );
  for (const d of detections) {
    if (y > 770) {
      pdf.addPage();
      header();
      y = table(102);
    }
    text(d.id, 44, y, 9);
    pdf.setFillColor(colors[d.class_id]).circle(90, y - 3, 3, "F");
    text(labels[d.class_id], 98, y, 9, true);
    text((d.confidence * 100).toFixed(2) + "%", 294, y, 9, true, ink, true);
    d.box.forEach((v, i) =>
      text(v.toFixed(2), 358 + i * 64, y, 9, false, ink, true),
    );
    rule(y + 8);
    y += 25;
  }
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    rule(790);
    text("Analysis ID   " + result.id, 36, 808, 8, false, muted);
    text("Page " + i + " of " + pages, 559, 808, 8, true, muted, true);
  }
  return pdf.output("blob");
}
