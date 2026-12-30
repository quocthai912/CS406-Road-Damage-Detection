import { decode, type Source } from "../image/api";
import type { Analysis } from "../image/types";
import type { Job } from "../video/types";

export const root = "/api/history";
export type Entry = {
  id: string;
  name: string;
  created_at: string;
  count: number;
  classes: number[];
  width: number;
  height: number;
} & (
  | { kind: "image" }
  | { kind: "video"; frames: number; hits: number; duration: number }
);
export type Listing = {
  items: Entry[];
  images: number;
  total: number;
  matched: number;
  page: number;
  revision: string;
};
export type Detail = { available: boolean } & (
  | { kind: "image"; mime: string; result: Analysis }
  | { kind: "video"; metadata: boolean; result: Job }
);
export type SavedImage = { source: Source; result: Analysis };

export async function request<T>(
  url: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw Error("This result is no longer available.");
  return response.json();
}
export async function loadImage(
  detail: Extract<Detail, { kind: "image" }>,
  signal: AbortSignal,
): Promise<SavedImage> {
  const { result, mime } = detail;
  const response = await fetch(root + "/" + result.id + "/image", { signal });
  if (!response.ok) throw Error("Image unavailable.");
  const source = await decode(
    new File([await response.blob()], result.image.name, { type: mime }),
  );
  return { source, result };
}
export async function remove(path: string) {
  const res = await fetch(root + path, { method: "DELETE" });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.detail ||
        "Unable to delete results. Try again.",
    );
}
