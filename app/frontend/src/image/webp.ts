// Some browsers ignore EXIF on WebP. Neutralize the tag on the preview copy
// and apply the transform once. The upload remains byte-for-byte unchanged.
function orientation(data: DataView) {
  if (data.getUint32(0) !== 0x52494646) return 1;
  let i = 12;
  while (i + 8 <= data.byteLength) {
    const length = data.getUint32(i + 4, true);
    if (data.getUint32(i) === 0x45584946) {
      const start = i + 8 + (data.getUint32(i + 8) === 0x45786966 ? 6 : 0);
      const little = data.getUint16(start) === 0x4949;
      const dir = start + data.getUint32(start + 4, little);
      const count = data.getUint16(dir, little);
      for (let j = 0; j < count; j++) {
        const entry = dir + 2 + j * 12;
        if (data.getUint16(entry, little) === 274) {
          const value = data.getUint16(entry + 8, little);
          data.setUint16(entry + 8, 1, little);
          return value;
        }
      }
      break;
    }
    i += 8 + length + (length % 2);
  }
  return 1;
}

export async function previewBlob(data: DataView<ArrayBuffer>, file: File) {
  const tag = orientation(data);
  if (tag < 2 || tag > 8) return file;
  const bitmap = await createImageBitmap(
    new Blob([data], { type: "image/webp" }),
  );
  const canvas = document.createElement("canvas");
  try {
    const { width: w, height: h } = bitmap;
    canvas.width = tag >= 5 ? h : w;
    canvas.height = tag >= 5 ? w : h;
    const transforms: Record<
      number,
      [number, number, number, number, number, number]
    > = {
      2: [-1, 0, 0, 1, w, 0],
      3: [-1, 0, 0, -1, w, h],
      4: [1, 0, 0, -1, 0, h],
      5: [0, 1, 1, 0, 0, 0],
      6: [0, 1, -1, 0, h, 0],
      7: [0, -1, -1, 0, h, w],
      8: [0, -1, 1, 0, 0, w],
    };
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(...transforms[tag]);
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error()))),
    );
  } finally {
    bitmap.close();
    canvas.width = 0;
  }
}
