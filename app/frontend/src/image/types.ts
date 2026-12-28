import config from "../../../model.json";
export const labels = config.labels.map(
  (name) => name[0].toUpperCase() + name.slice(1),
);
export const colors = ["#3B82F6", "#8B5CF6", "#F97316", "#EAB308", "#EF4444"];
export const samples = [
  "longitudinal",
  "transverse",
  "alligator",
  "other",
  "pothole",
  "clear",
].map((id, i) => ({
  id,
  label: labels[i] ?? "Clear road",
  color: colors[i] ?? "#94A3B8",
  src: "/samples/" + id + ".png",
}));
export type Settings = { conf: number; iou: number };
export const defaults: Settings = { conf: 0.2212, iou: 0.6 };
export type Detection = {
  id: string;
  class_id: number;
  class_name: string;
  confidence: number;
  box: [number, number, number, number];
};
export type Analysis = {
  id: string;
  created_at: string;
  image: { name: string; width: number; height: number };
  model: string;
  device: string;
  config: Settings & { imgsz: number };
  inference_ms: number;
  total_ms: number;
  detections: Detection[];
};
