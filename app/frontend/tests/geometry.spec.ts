import { test, expect } from "@playwright/test";
import { fit, project } from "../src/image/geometry";

test("image fit preserves aspect and centers letterboxing", () => {
  for (const [naturalWidth, naturalHeight, scale, left, top] of [
    [1000, 2000, 0.2, 300, 0],
    [2000, 500, 0.4, 0, 100],
    [500, 500, 0.8, 200, 0],
  ]) {
    const projection = project(fit, 800, 400, { naturalWidth, naturalHeight });
    expect(projection).toMatchObject({ scale, left, top });
    expect(projection.left + (naturalWidth * projection.scale) / 2).toBe(400);
    expect(projection.top + (naturalHeight * projection.scale) / 2).toBe(200);
  }
});

test("pan clamps to edges and preserves the same image center after resize", () => {
  const image = { naturalWidth: 1200, naturalHeight: 600 };
  const zoomed = project({ ...fit, zoom: 1.5 }, 800, 400, image);
  expect(zoomed).toMatchObject({ left: -200, top: -100, scale: 1 });
  expect(project(zoomed.pan(-900, 800), 800, 400, image)).toMatchObject({
    left: -400,
    top: 0,
  });
  expect(project(zoomed.pan(80, -20), 1600, 800, image)).toMatchObject({
    left: -240,
    top: -240,
    scale: 2,
  });
});
