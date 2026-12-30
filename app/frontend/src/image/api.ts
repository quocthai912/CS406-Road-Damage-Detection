import { previewBlob } from "./webp";
import type { Analysis, Settings } from "./types";
export type Source = { file: File; image: HTMLImageElement };
export class InputError extends Error {
  constructor(
    public title: string,
    message: string,
  ) {
    super(message);
  }
}
function size(width: number, height: number) {
  if (
    Math.min(width, height) < 16 ||
    Math.max(width, height) > 12000 ||
    width * height > 25000000
  )
    throw new InputError(
      "Invalid image size",
      "Choose an image with sides of 16–12,000 px and at most 25 megapixels.",
    );
}
// Inspect dimensions before asking the browser to allocate a decoded bitmap.
function inspect(data: DataView) {
  const animated = () => {
    throw new InputError("Animated image", "Choose a single still image.");
  };
  if (data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a) {
    size(data.getUint32(16), data.getUint32(20));
    for (let i = 8; i + 8 <= data.byteLength; i += 12 + data.getUint32(i)) {
      if (data.getUint32(i + 4) === 0x6163544c) animated();
    }
    return;
  }
  if (data.getUint32(0) === 0x52494646 && data.getUint32(8) === 0x57454250) {
    const chunk = data.getUint32(12);
    if (chunk === 0x56503858) {
      if (data.getUint8(20) & 2) animated();
      return size(
        (data.getUint32(24, true) & 0xffffff) + 1,
        (data.getUint32(26, true) >>> 8) + 1,
      );
    }
    if (chunk === 0x5650384c) {
      const bits = data.getUint32(21, true);
      return size((bits & 16383) + 1, ((bits >>> 14) & 16383) + 1);
    }
    if (chunk === 0x56503820)
      return size(
        data.getUint16(26, true) & 16383,
        data.getUint16(28, true) & 16383,
      );
  }
  if (data.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 8 < data.byteLength && data.getUint8(i) === 255) {
      while (data.getUint8(i) === 255) i++;
      const marker = data.getUint8(i++);
      if (
        [
          192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
        ].includes(marker)
      )
        return size(data.getUint16(i + 5), data.getUint16(i + 3));
      const length = data.getUint16(i);
      if (length < 2) break;
      i += length;
    }
  }
  throw new InputError(
    "Unsupported file type",
    "Choose a JPG, PNG or WebP image.",
  );
}
export async function decode(file: File): Promise<Source> {
  if (file.size > 20 * 1024 * 1024)
    throw new InputError("File too large", "Choose an image up to 20 MiB.");
  try {
    const bytes = new DataView(await file.arrayBuffer());
    inspect(bytes);
    const image = new Image();
    const url = URL.createObjectURL(await previewBlob(bytes, file));
    try {
      image.src = url;
      await image.decode();
      size(image.naturalWidth, image.naturalHeight);
      return { image, file };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (e) {
    if (e instanceof InputError) throw e;
    throw new InputError(
      "Invalid image",
      "This file could not be decoded. Choose a JPG, PNG or WebP image.",
    );
  }
}
export async function analyze(
  { file, image }: Source,
  settings: Settings,
  signal: AbortSignal,
): Promise<Analysis> {
  const form = new FormData();
  form.append("file", file);
  form.append("conf", String(settings.conf));
  form.append("iou", String(settings.iou));
  const response = await fetch("/api/image/analyze", {
    method: "POST",
    body: form,
    signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string" ? data.detail : "Analysis failed.",
    );
  if (
    !data.id ||
    !Array.isArray(data.detections) ||
    data.image?.width !== image.naturalWidth ||
    data.image?.height !== image.naturalHeight
  )
    throw new Error("Invalid analysis response.");
  return data;
}
