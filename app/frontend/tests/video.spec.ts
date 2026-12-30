import { test, expect, type Page } from "@playwright/test";
import type { Job } from "../src/video/types";

const dir = "../screenshots/b053/";
const sizes = [
  [1920, 1080],
  [1536, 864],
  [1280, 720],
  [1366, 768],
];
async function shots(page: Page, id: number, all = false) {
  for (const [width, height] of all ? sizes : [sizes[3]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    if (id === 14) {
      const seek = page.getByLabel("Seek");
      await seek.hover({
        position: { x: (await seek.boundingBox())!.width * 0.72, y: 4 },
      });
      await expect
        .poll(() =>
          page
            .locator(".vp-preview video")
            .evaluate(
              (v: HTMLVideoElement) =>
                v.readyState >= 2 && !v.seeking && v.currentTime > 4,
            ),
        )
        .toBe(true);
    }
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.screenshot({ path: dir + width + "-" + id + ".png" });
  }
}
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function open(page: Page) {
  await page.goto("/video");
  await expect(page.locator(".badge")).toHaveText("Model ready", {
    timeout: 30000,
  });
}
async function choose(page: Page, name: string) {
  await page.locator("input[type=file]").setInputFiles(dir + name);
  await expect(button(page, "Analyze video")).toBeEnabled({ timeout: 15000 });
  await expect
    .poll(() =>
      page
        .locator(".vp-stage video")
        .evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThan(1);
}
const session = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("roadvision.video")!));
test.afterEach(async ({ page }) => {
  const id = (await session(page))?.source?.id;
  if (id) await page.request.delete("/api/video/" + id);
});
test("real video playback, filter scope, export and threshold changes", async ({
  page,
}) => {
  test.setTimeout(90000);
  let runs = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/video/jobs") && r.method() === "POST") runs++;
  });
  const click = (name: string) => button(page, name).click();
  await open(page);
  await shots(page, 1, true);
  await choose(page, "route.mp4");
  await shots(page, 5, true);
  const preview = page.locator(".vp-stage video");
  await preview.evaluate((v: HTMLVideoElement) => {
    v.currentTime = v.duration - 0.2;
  });
  await click("Play video");
  const replay = button(page, "Replay video");
  await expect(replay.locator("svg")).toHaveCSS("fill", "none");
  await page.screenshot({ path: dir + "1366-replay-preview.png" });
  await replay.click();
  await expect(button(page, "Pause")).toBeVisible();
  await click("Pause");
  expect(runs).toBe(0);
  await click("Analyze video");
  const boxes = page.locator(".vp-hit");
  await expect(boxes.first()).toBeVisible({ timeout: 30000 });
  const job: Job = (await session(page)).job;
  expect(job.processed).toBe(72);
  await page.mouse.move(0, 0);
  await shots(page, 12, true);
  const metrics = page.locator(".ia-metrics");
  const summary = await metrics.innerText();
  const media = page.locator(".vp-stage video");
  const time = () => media.evaluate((v: HTMLVideoElement) => v.currentTime);
  await click("Play");
  await expect.poll(time).toBeGreaterThan(0.1);
  await shots(page, 13, true);
  await click("Pause");
  await page.locator(".vp-player").press("Home");
  await expect.poll(time).toEqual(0);
  await click("Next frame");
  await expect(page.locator(".vp-head")).toContainText("Frame 2 of 72");
  await click("Previous frame");
  await expect.poll(time).toEqual(0);
  await page.getByLabel("Seek").hover({ position: { x: 580, y: 4 } });
  await expect(page.locator(".vp-preview")).toBeVisible();
  await shots(page, 14, true);
  expect(await time()).toBe(0);
  await click("Boxes");
  await expect(boxes).toHaveCount(0);
  await shots(page, 15);
  await click("Boxes");
  await click("Hide all");
  await expect(page.locator(".vp-list")).toContainText("hidden by filters");
  await shots(page, 17);
  await page.getByLabel("Pothole", { exact: true }).check();
  await shots(page, 16, true);
  expect(await metrics.innerText()).toBe(summary);
  await click("Show all");
  await page.locator(".vp-list button").first().click();
  await expect(boxes.first()).toHaveAttribute("aria-pressed", "true");
  await page.locator(".vp-list button").first().click();
  await click("Full screen");
  await expect(page.locator(".vp-player")).toHaveAttribute("data-full", "true");
  await shots(page, 20, true);
  await click("Exit full screen");
  await media.evaluate((v: HTMLVideoElement) => (v.currentTime = 2.5));
  await expect(page.locator(".vp-list")).toContainText("No detections");
  await expect(boxes).toHaveCount(0);
  await shots(page, 18);
  await media.evaluate((v: HTMLVideoElement) => (v.currentTime = 5.85));
  await click("Play");
  await expect(button(page, "Replay")).toBeVisible();
  await expect(replay.locator("svg")).toHaveCSS("fill", "none");
  await shots(page, 21);
  await replay.click();
  await expect.poll(time).toBeLessThan(2);
  await click("Pause");
  await click("Hide all");
  for (const format of ["MP4", "CSV", "PDF"]) {
    await click("Export results");
    await page
      .locator(".export-dialog label")
      .filter({ hasText: format })
      .click();
    if (format === "MP4") await shots(page, 23, true);
    const event = page.waitForEvent("download");
    if (format === "CSV") {
      await page.route("**/export/csv?*", (r) => r.abort(), { times: 1 });
      await click("Download CSV");
      await expect(button(page, "Retry export")).toBeVisible();
      await shots(page, 26);
      await click("Retry export");
    } else await click("Download " + format);
    if (format === "MP4") await shots(page, 24);
    const download = await event;
    await download.saveAs(dir + download.suggestedFilename());
    expect(await download.failure()).toBeNull();
    await expect(page.locator(".export-notice")).toBeVisible();
    if (format === "MP4") await shots(page, 25);
  }
  await click("Settings");
  await page.getByLabel("Confidence threshold").press("End");
  await shots(page, 22);
  await click("Cancel");
  expect(runs).toBe(1);
  await click("Settings");
  await page.getByLabel("Confidence threshold").press("End");
  await click("Apply & reanalyze");
  await expect(page.getByText("No detections", { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await expect(metrics).toContainText("—");
  await shots(page, 19, true);
  expect(runs).toBe(2);
});

test("real cancellation, navigation, reconnection and source reuse", async ({
  page,
}) => {
  test.setTimeout(60000);
  await open(page);
  await choose(page, "long.mp4");
  let runs = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/video/jobs")) runs++;
  });
  // A burst before React re-renders must still submit just one job.
  await button(page, "Analyze video").evaluate((el: HTMLButtonElement) => {
    for (let i = 0; i < 6; i++) el.click();
  });
  await expect(page.getByText("Analyzing frames")).toBeVisible();
  expect(runs).toBe(1);
  await shots(page, 7, true);
  await button(page, "Cancel analysis").click();
  await shots(page, 8, true);
  await button(page, "Keep processing").click();
  await page.getByRole("link", { name: "History" }).click();
  await page.getByRole("link", { name: "Video Analysis" }).click();
  await button(page, "Cancel analysis").click();
  await page
    .getByRole("dialog")
    .getByText("Cancel analysis", { exact: true })
    .click();
  await expect(button(page, "Restart analysis")).toBeEnabled();
  await shots(page, 10);
  const id = (await session(page)).job.id;
  expect(
    (await (await page.request.get("/api/video/jobs/" + id)).json()).status,
  ).toBe("cancelled");
  await page.route("**/jobs/*/events", (route) => route.abort(), { times: 1 });
  await button(page, "Restart analysis").click();
  await expect(page.getByText("Connection interrupted")).toBeVisible();
  await shots(page, 28, true);
  await page.reload();
  await expect(page.getByText("Video summary")).toBeVisible({ timeout: 30000 });
  expect(runs).toBe(2);
  await button(page, "Settings").click();
  await page.getByLabel("IoU threshold").press("ArrowLeft");
  await button(page, "Apply & reanalyze").click();
  await button(page, "Cancel analysis").click();
  await page
    .getByRole("dialog")
    .getByText("Cancel analysis", { exact: true })
    .click();
  await button(page, "Restore previous results").click();
  await expect(page.getByText("Video summary")).toBeVisible();
  expect(runs).toBe(3);
});

test("reject invalid input, cancel upload and step by VFR timestamps", async ({
  page,
}) => {
  await open(page);
  const input = page.locator("input[type=file]");
  const dataTransfer = await page.evaluateHandle(() => {
    const t = new DataTransfer();
    t.items.add(new File(["corrupt"], "bad.mp4"));
    return t;
  });
  const zone = page.locator(".ia-drop");
  await zone.dispatchEvent("dragover", { dataTransfer });
  await shots(page, 2);
  await zone.dispatchEvent("drop", { dataTransfer });
  await expect(page.getByRole("alert")).toContainText("bad.mp4");
  await shots(page, 3);
  await page.route(
    "**/upload?*",
    async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.abort();
    },
    { times: 1 },
  );
  await input.setInputFiles(dir + "route.mp4");
  await shots(page, 4);
  await button(page, "Cancel upload").click();
  await expect(button(page, "Browse files")).toBeVisible();
  await choose(page, "variable.mp4");
  await button(page, "Analyze video").click();
  await expect(page.getByText("Video summary")).toBeVisible({ timeout: 15000 });
  await button(page, "Next frame").click();
  await expect
    .poll(() =>
      page
        .locator(".vp-stage video")
        .evaluate((v: HTMLVideoElement) => v.currentTime),
    )
    .toBeCloseTo(0.125, 2);
});
test("model gate, queued, finalizing, cancellation, failure and expired job (mocked states)", async ({
  page,
}) => {
  await page.route("**/api/model/status", (r) =>
    r.fulfill({
      json: {
        state: "loading",
        model: "YOLOv5su + CoordAtt",
        classes: 5,
        input_size: 640,
      },
    }),
  );
  await page.goto("/video");
  await expect(page.getByRole("dialog")).toBeVisible();
  await shots(page, 30);
  await page.unroute("**/api/model/status");
  await page.route("**/api/model/status", (r) => r.abort(), { times: 1 });
  await page.reload();
  await expect(
    page.getByText("Model unavailable", { exact: true }),
  ).toBeVisible();
  await shots(page, 29);
  await button(page, "Retry connection").click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await choose(page, "route.mp4");
  const video = (await session(page)).source;
  let state = "queued",
    id = "";
  await page.route("**/video/jobs", (r) => {
    id = r.request().postDataJSON().id;
    return r.fulfill({ json: { id } });
  });
  await page.route("**/video/jobs/*", (r) =>
    state === "expired"
      ? r.fulfill({ status: 404 })
      : r.fulfill({
          json: {
            id,
            video,
            status: state,
            device: "CPU",
            model: "YOLOv5su + CoordAtt",
            total: video.frames,
            processed: state === "finalizing" ? video.frames : 0,
            error:
              state === "failed"
                ? "Processing failed. Your source video is still available."
                : null,
          },
        }),
  );
  await page.addInitScript(() =>
    Object.defineProperty(window, "EventSource", { value: undefined }),
  );
  await page.reload();
  await button(page, "Analyze video").click();
  await expect(page.getByText("Waiting to start")).toBeVisible();
  await shots(page, 6);
  state = "cancelling";
  await expect(page.getByText("Cancelling analysis…")).toBeVisible();
  await shots(page, 9);
  state = "cancelled";
  await button(page, "Restart analysis").click();
  state = "finalizing";
  await expect(page.getByText("Finalizing video…")).toBeVisible();
  await shots(page, 11);
  state = "failed";
  await expect(button(page, "Try again")).toBeVisible();
  await shots(page, 27);
  state = "expired";
  await button(page, "Try again").click();
  await expect(page.getByRole("alert")).toContainText("no longer available");
});
