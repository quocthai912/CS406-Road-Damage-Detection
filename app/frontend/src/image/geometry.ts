export type View = { zoom: number; x: number; y: number };
export const fit: View = { zoom: 1, x: 0, y: 0 };
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

// Store offsets as fractions of the rendered image, so pan survives resize.
export function project(
  view: View,
  width: number,
  height: number,
  image: Pick<HTMLImageElement, "naturalWidth" | "naturalHeight">,
) {
  const scale =
    Math.min(width / image.naturalWidth, height / image.naturalHeight) *
    view.zoom;
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  const maxX = Math.max(0, (w - width) / 2);
  const maxY = Math.max(0, (h - height) / 2);
  const dx = clamp(view.x * w, -maxX, maxX);
  const dy = clamp(view.y * h, -maxY, maxY);
  const left = (width - w) / 2 + dx;
  const top = (height - h) / 2 + dy;
  return {
    scale,
    w,
    h,
    left,
    top,
    pan: (x: number, y: number): View => ({
      zoom: view.zoom,
      x: clamp(dx + x, -maxX, maxX) / w,
      y: clamp(dy + y, -maxY, maxY) / h,
    }),
  };
}
