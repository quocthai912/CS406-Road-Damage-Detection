import type { Detection, Settings } from "../image/types";
export type { Detection };
export type Video = {
  id: string;
  name: string;
  width: number;
  height: number;
  duration: number;
  fps: number;
  frames: number | null;
  codec: string;
  audio: boolean;
  size: number;
  audio_warning?: string | null;
};
export type Job = {
  id: string;
  video: Video;
  created_at: string;
  status:
    | "queued"
    | "processing"
    | "finalizing"
    | "completed"
    | "cancelling"
    | "cancelled"
    | "failed";
  config: Settings & { imgsz: number };
  model: string;
  device: string;
  processed: number;
  total: number | null;
  elapsed: number;
  error: string | null;
  stats: null | {
    frames_with_detections: number;
    total_detections: number;
    average_confidence: number | null;
    class_frames: number[];
  };
};
export type Timeline = { timestamps: number[]; markers: number[] };
export type Frame = {
  index: number;
  timestamp: number;
  detections: Detection[];
};
