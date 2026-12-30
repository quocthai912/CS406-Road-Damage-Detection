import { test, expect, type Page } from "@playwright/test";
const api = "**/api/image/analyze";
const snapshot = (page: Page, id: number) =>
  page.screenshot({ path: "../screenshots/b052/1366-" + id + ".png" });
test.use({ viewport: { width: 1366, height: 768 } });

test("drag, invalid files, EXIF rotation, repeated changes and removal", async ({
  page,
}) => {
  await page.goto("/image");
  await expect(page.getByText("Model ready")).toBeVisible();
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/image/analyze")) requests++;
  });
  const area = page.locator(".ia-drop");
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(
      new File(["not a real jpeg"], "bad.jpg", { type: "image/jpeg" }),
    );
    return data;
  });
  await area.dispatchEvent("dragover", { dataTransfer });
  await expect(page.getByText("Drop to preview")).toBeVisible();
  await snapshot(page, 2);
  await area.dispatchEvent("dragleave", { dataTransfer });
  await expect(page.getByText("Drop a road image here")).toBeVisible();
  await area.dispatchEvent("drop", { dataTransfer });
  await expect(page.getByRole("alert")).toContainText("bad.jpg");
  await snapshot(page, 3);
  await dataTransfer.evaluate((data) =>
    data.items.add(new File(["x"], "2.jpg")),
  );
  await area.dispatchEvent("drop", { dataTransfer });
  await expect(
    page.getByText("Choose one image", { exact: true }),
  ).toBeVisible();
  await dataTransfer.dispose();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(
      new File([new Uint8Array(20 * 1024 * 1024 + 1)], "large.png"),
    );
    document
      .querySelector(".ia-drop")!
      .dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer: data }),
      );
  });
  await expect(page.getByText("File too large")).toBeVisible();
  for (const type of ["png", "jpeg", "webp"]) {
    await page.evaluate(async (type) => {
      const canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 60;
      canvas.getContext("2d", { alpha: false })!.fillRect(0, 0, 50, 60);
      const blob = await new Promise<Blob>((resolve) =>
        canvas.toBlob((b) => resolve(b!), "image/" + type),
      );
      const raw = new Uint8Array(await blob.arrayBuffer());
      // Big-endian TIFF IFD0 with EXIF orientation 6 (90 degrees clockwise).
      const exif = new Uint8Array([
        77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0,
        0, 0, 0,
      ]);
      let bytes = raw;
      if (type === "jpeg")
        bytes = new Uint8Array([
          ...raw.slice(0, 2),
          255,
          225,
          0,
          34,
          69,
          120,
          105,
          102,
          0,
          0,
          ...exif,
          ...raw.slice(2),
        ]);
      // 100 × 60 still WebP encoded by Pillow with EXIF orientation 6.
      if (type === "webp")
        bytes = Uint8Array.from(
          atob(
            "UklGRooAAABXRUJQVlA4WAoAAAAIAAAAYwAAOwAAVlA4IEoAAAAwBACdASpkADwAPm02mUmkIyKhISgAgA2JaQAACLUStWrVq1atWrVq00AA/vpoq//+hJ//xNn/9Js+EV/SXS4016FyOhAAAAAAAEVYSUYaAAAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAA=",
          ),
          (c) => c.charCodeAt(0),
        );
      const data = new DataTransfer();
      data.items.add(new File([bytes], "photo." + type, { type: blob.type }));
      document
        .querySelector(".ia-drop")!
        .dispatchEvent(
          new DragEvent("drop", { bubbles: true, dataTransfer: data }),
        );
    }, type);
    const dimensions = type === "png" ? "100 × 60 px" : "60 × 100 px";
    await expect(page.getByText(dimensions)).toBeVisible();
    const before = requests;
    await page.getByText("Analyze image", { exact: true }).click();
    await expect(page.getByText("Complete", { exact: true })).toBeVisible();
    await expect(page.getByText(dimensions)).toBeVisible();
    expect(requests).toBe(before + 1);
    await page.getByText("New image").click();
  }
  const input = page.locator("input[type=file]");
  for (let i = 0; i < 8; i++) {
    const file = i % 2 ? "clear" : "pothole";
    await input.setInputFiles("public/samples/" + file + ".png");
    await expect(page.getByText(file + ".png", { exact: true })).toBeVisible();
  }
  await page.getByLabel("Remove image").click();
  await expect(area).toBeVisible();
  expect(requests).toBe(3);
});

test("model recovery leaves the sample in preview until confirmed", async ({
  page,
}) => {
  let phase = "offline",
    requests = 0;
  const { default: config } = await import("../../model.json", {
    with: { type: "json" },
  });
  await page.route("**/api/model/**", (route) => {
    if (route.request().method() === "POST") phase = "loading";
    if (phase === "offline") return route.abort();
    if (phase === "loading")
      return route.fulfill({
        json: {
          state: phase,
          model: config.model,
          classes: 5,
          input_size: config.input_size,
          device: null,
        },
      });
    return route.continue();
  });
  page.on("request", (r) => {
    if (r.url().endsWith("/api/image/analyze")) requests++;
  });
  await page.goto("/image?sample=clear");
  await expect(
    page.getByRole("heading", { name: "Model unavailable", exact: true }),
  ).toBeVisible();
  await snapshot(page, 21);
  await page.getByText("Retry connection").click();
  await expect(page.getByText("Back to overview")).toBeVisible();
  await snapshot(page, 22);
  expect(requests).toBe(0);
  phase = "live";
  await expect(page.getByText("Ready to analyze")).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole("button", { name: "Analyze image" }).click();
  await expect(page.getByText("Complete", { exact: true })).toBeVisible();
  expect(requests).toBe(1);
});

test("failure, duplicate submit guard, settings rollback and recovery", async ({
  page,
}) => {
  let requests = 0;
  await page.route(api, async (route) => {
    requests++;
    if (requests === 1 || requests === 3) {
      await new Promise((resolve) => setTimeout(resolve, 550));
      return route.fulfill({
        status: 500,
        json: {
          detail: "Analysis interrupted. Your image is still available.",
        },
      });
    }
    return route.continue();
  });
  await page.goto("/image");
  await page.locator("input[type=file]").setInputFiles("../backend/road.png");
  const run = page.getByText("Analyze image", { exact: true });
  await run.click();
  await expect(page.locator(".ia-run button")).toBeDisabled();
  await expect(page.getByLabel("IoU threshold")).toBeDisabled();
  await snapshot(page, 5);
  await expect(page.getByText("Analysis failed")).toBeVisible();
  await snapshot(page, 20);
  await page.getByText("Try again").click();
  await expect(page.locator(".rv-box")).toHaveCount(2);
  await page.getByText("Settings", { exact: true }).click();
  await page.getByLabel("IoU threshold").press("Home");
  await page.getByText("Reset").click();
  await expect(page.getByLabel("IoU threshold")).toHaveValue("0.6");
  await page.getByLabel("Confidence threshold").press("End");
  await page.getByText("Apply & reanalyze").click();
  await expect(page.getByText(/Showing previous results/)).toBeVisible();
  await expect(page.locator(".rv-box")).toHaveCount(2);
  await page.getByText("Try again").click();
  await expect(page.getByText("No detections", { exact: true })).toBeVisible();
  expect(requests).toBe(4);
});

test("discard old request when navigating to another sample", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let requests = 0;
  await page.route(api, async (route) => {
    if (++requests !== 1) return route.continue();
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  await page.goto("/image?sample=longitudinal");
  await page.getByRole("button", { name: "Analyze image" }).click();
  await expect(page.locator(".ia-busy")).toBeVisible();
  await page.getByRole("link", { name: "Overview" }).click();
  await page.getByRole("link", { name: "Clear road" }).click();
  await expect(page.getByText("Ready to analyze")).toBeVisible();
  expect(requests).toBe(1);
  await page.getByRole("button", { name: "Analyze image" }).click();
  await expect(page.getByText("No detections", { exact: true })).toBeVisible();
  release();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("clear.png", { exact: true })).toBeVisible();
  await expect(page.locator(".rv-box")).toHaveCount(0);
  expect(requests).toBe(2);
});
