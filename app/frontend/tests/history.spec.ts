import { test, expect, type Page } from "@playwright/test";
import type { Listing } from "../src/history/api";

const dir = "../screenshots/b054/";
const sizes = [
  [1920, 1080],
  [1536, 864],
  [1280, 720],
  [1366, 768],
];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function startVideo(page: Page, file: string) {
  // MH02 and MH03 both have a hidden file input during route transitions.
  const video = page.locator(".va-page");
  await expect(
    video.getByRole("button", { name: "Browse files" }),
  ).toBeVisible();
  await video
    .locator('input[type="file"][accept*=".mp4"]')
    .setInputFiles("../screenshots/b053/" + file);
  await expect(video.getByTitle(file, { exact: true })).toBeVisible();
  const analyze = video.getByRole("button", {
    name: "Analyze video",
    exact: true,
  });
  await expect(analyze).toBeEnabled();
  await analyze.click();
}

async function snap(page: Page, n: number, all = false) {
  for (const [width, height] of all ? sizes : [sizes[3]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    if (n === 9)
      await expect
        .poll(() =>
          page
            .locator("dialog video")
            .evaluate((el: HTMLVideoElement) => el.readyState),
        )
        .toBeGreaterThanOrEqual(2);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: dir + width + "-" + n + ".png" });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (n === 1)
      expect(
        await page.evaluate(() => document.documentElement.scrollHeight),
      ).toBe(height);
  }
}
test("isolated server: saved analyses, search, replay, downloads and deletion", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(150000);
  expect(baseURL).toBe("http://127.0.0.1:5174");
  const click = (name: string) => button(page, name).click();
  const search = page.getByLabel("Search by file name");
  const rows = page.locator(".hs-row:not(.hs-labels)");
  const list = async (): Promise<Listing> =>
    (await page.request.get("/api/history")).json();
  await page.goto("/history");
  await expect(page.getByText("No analyses yet")).toBeVisible();
  await snap(page, 2, true);
  await expect(page.locator(".badge")).toHaveText("Model ready", {
    timeout: 60000,
  });
  async function analyzeVideo(file: string) {
    await page.goto("/video");
    if (
      await page.evaluate(
        () =>
          !!JSON.parse(sessionStorage.getItem("roadvision.video") ?? "{}")
            .source,
      )
    )
      await click("New video");
    await startVideo(page, file);
    await page.locator(".ia-state.ia-success").waitFor({ timeout: 30000 });
  }
  await analyzeVideo("variable.mp4");
  for (const file of [
    "other",
    "pothole",
    "alligator",
    "clear",
    "longitudinal",
    "longitudinal",
  ]) {
    const bytes = await (
      await page.request.get("/samples/" + file + ".png")
    ).body();
    const res = await page.request.post("/api/image/analyze", {
      multipart: {
        file: { name: file + ".png", mimeType: "image/png", buffer: bytes },
        conf: file === "clear" ? "1" : "0.2212",
      },
    });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  await analyzeVideo("route.mp4");
  const saved = await list();
  expect(saved.total).toBe(8);
  expect(saved.images).toBe(6);
  expect(saved.items[0].count).toBeGreaterThan(0);
  let inference = 0;
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      /\/(image\/analyze|video\/jobs)$/.test(r.url())
    )
      inference++;
  });
  await page.goto("/history");
  await expect(rows).toHaveCount(5);
  await snap(page, 1, true);
  await page.locator(".badge").click();
  await snap(page, 18);
  await page.keyboard.press("Escape");
  await search.fill("LONGItudinal");
  await expect(rows).toHaveCount(2);
  await snap(page, 3);
  await click("Clear search");
  await click("Videos 2");
  await expect(rows).toHaveCount(2);
  await snap(page, 4);
  await click("Clear history");
  await expect(page.getByRole("dialog")).toContainText("6 images and 2 videos");
  await snap(page, 14);
  await page.keyboard.press("Escape");
  await search.fill("bridge");
  await expect(page.getByText("No matching results")).toBeVisible();
  await snap(page, 5);
  await search.fill("ROUTE");
  await expect(rows).toHaveCount(1);
  await click("Clear search");
  await click("All 8");
  await click("Sort results");
  await snap(page, 6);
  await click("Oldest first");
  await expect(rows.first()).toContainText("variable.mp4");
  await click("Sort results");
  await click("File name (A–Z)");
  await expect(rows.first()).toContainText("alligator");
  await click("Sort results");
  await click("Newest first");
  await click("Next page");
  await expect(rows).toHaveCount(3);
  await snap(page, 7, true);
  await page.reload();
  await expect(rows).toHaveCount(3);
  await click("Previous page");
  await click("View clear.png");
  await expect(page.getByRole("dialog")).toContainText("No boxes passed");
  await snap(page, 10);
  await page.keyboard.press("Escape");
  await expect(button(page, "View clear.png")).toBeFocused();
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
  await page.reload();
  await expect(rows).toHaveCount(5);
  await page.locator(".badge").click();
  await snap(page, 19);
  await page.keyboard.press("Escape");
  await page.unroute("**/api/model/status");
  await page.route("**/api/model/status", (r) => r.abort());
  await page.reload();
  await expect(page.locator(".badge")).toHaveText("Model offline");
  await page.locator(".badge").click();
  await snap(page, 20);
  await page.keyboard.press("Escape");
  await rows.nth(1).locator(".view").click();
  await page.getByRole("link", { name: "Open in Image Analysis" }).click();
  await expect(page.locator(".ia-state")).toHaveText("Complete");
  await page.reload();
  await expect(page.locator(".ia-state")).toHaveText("Complete");
  await page.goBack();
  await click("View route.mp4");
  await page.getByRole("link", { name: "Open in Video Analysis" }).click();
  await expect(page.getByText("Video summary")).toBeVisible();
  await click("Next frame");
  await expect(page.locator(".vp-head")).toContainText("Frame 2 of");
  await page.goBack();

  // Replace both current results with older ones while the model is offline.
  const nav = (name: string) =>
    page.getByRole("link", { name, exact: true }).click();
  await click("View clear.png");
  await nav("Open in Image Analysis");
  await expect(page).toHaveURL("/image");
  await expect(page.getByText("No detections", { exact: true })).toBeVisible();
  await nav("History");
  await click("Next page");
  await click("View variable.mp4");
  await nav("Open in Video Analysis");
  await expect(page).toHaveURL("/video");
  const ids = () =>
    page.evaluate(() => [
      JSON.parse(sessionStorage.getItem("roadvision.image")!).id,
      JSON.parse(sessionStorage.getItem("roadvision.video")!).job.id,
    ]);
  const second: Listing = await (
    await page.request.get("/api/history?page=2")
  ).json();
  const expected = [
    saved.items.find((item) => item.name === "clear.png")!.id,
    second.items.find((item) => item.name === "variable.mp4")!.id,
  ];
  for (const reload of [false, true]) {
    await nav("Overview");
    await nav("Image Analysis");
    if (reload) await page.reload();
    await expect(page.getByText("clear.png", { exact: true })).toBeVisible();
    await expect(
      page.getByText("No detections", { exact: true }),
    ).toBeVisible();
    await nav("Video Analysis");
    if (reload) await page.reload();
    await expect(page.getByText("Video summary")).toBeVisible();
    await expect(page.locator(".vp-head")).toContainText("Frame 1 of 36");
    expect(await ids()).toEqual(expected);
  }
  expect(inference).toBe(0);
  expect((await list()).total).toBe(8);
  await nav("History");
  await click("Previous page");
  await page.unroute("**/api/model/status");
  await page.reload();
  await expect(page.locator(".badge")).toHaveText("Model ready");
  for (const [index, n, formats] of [
    [1, 8, ["PNG", "CSV", "PDF"]],
    [0, 9, ["MP4", "CSV", "PDF"]],
  ] as const) {
    await rows.nth(index).locator(".view").click();
    await page.locator(".hs-detail").waitFor();
    await snap(page, n, true);
    await click("Download");
    for (const [i, format] of formats.entries()) {
      if (i) await rows.nth(index).locator(".download").click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("label").filter({ hasText: format }).click();
      if (n === 9 && !i) await snap(page, 11, true);
      const event = page.waitForEvent("download");
      await click("Download " + format);
      const file = await event;
      await file.saveAs(dir + file.suggestedFilename());
      expect(await file.failure()).toBeNull();
      await expect(page.locator(".hs-toast")).toContainText("Download started");
      if (n === 9 && !i) await snap(page, 12);
      await page
        .locator(".hs-toast")
        .getByRole("button", { name: "Dismiss" })
        .click();
      await expect(page.locator(".hs-toast")).toBeHidden();
    }
  }
  expect(inference).toBe(0);
  expect((await list()).total).toBe(8);
  await page.route(
    "**/api/history/" + saved.items[0].id,
    async (r) => {
      const response = await r.fetch();
      await r.fulfill({
        json: { ...(await response.json()), available: false },
      });
    },
    { times: 1 },
  );
  await click("View route.mp4");
  await expect(button(page, "Download CSV")).toBeVisible();
  await snap(page, 16);
  const fallback = page.waitForEvent("download");
  await click("Download CSV");
  expect(await (await fallback).failure()).toBeNull();
  expect(inference).toBe(0);
  await click("Delete route.mp4");
  await expect(button(page, "Cancel")).toBeFocused();
  await snap(page, 13);
  await page.route(
    "**/api/history/*",
    (r) => r.fulfill({ status: 500, json: { detail: "Delete failed" } }),
    { times: 1 },
  );
  await click("Delete result");
  await expect(page.getByRole("alert")).toHaveText("Delete failed");
  expect((await list()).total).toBe(8);
  await click("Delete result");
  await expect(page.locator(".hs-total")).toHaveText("7");
  await snap(page, 15);
  await page.locator(".hs-toast button").press("Enter");
  await expect(page.locator(".hs-toast")).toBeHidden();
  await click("Next page");
  for (const n of [6, 5]) {
    await rows.last().locator(".delete").click();
    await click("Delete result");
    await expect(page.locator(".hs-total")).toHaveText(String(n));
  }
  await expect(rows).toHaveCount(5);
  await search.fill("clear");
  await expect(rows).toHaveCount(1);
  await click("Clear history");
  await expect(page.getByRole("dialog")).toContainText("5 images and 0 videos");
  await page
    .getByRole("dialog")
    .getByText("Clear history", { exact: true })
    .click();
  await expect(page.getByText("No analyses yet")).toBeVisible();
  expect((await list()).total).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() => [
        JSON.parse(sessionStorage.getItem("roadvision.image")!).id ?? null,
        JSON.parse(sessionStorage.getItem("roadvision.video")!).job ?? null,
      ]),
    )
    .toEqual([null, null]);
  await page.route("**/api/history?*", (r) => r.abort(), { times: 1 });
  await page.reload();
  await expect(page.getByText("History unavailable")).toBeVisible();
  await snap(page, 17);
  await click("Try again");
  await expect(page.getByText("No analyses yet")).toBeVisible();

  // Navigate while a submitted image is still on its way to the server.
  await page.goto("/image?sample=pothole");
  await expect(button(page, "Analyze image")).toBeEnabled();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/image/analyze", async (route) => {
    await gate;
    await route.continue();
  });
  const submitted = page.waitForRequest("**/api/image/analyze");
  await click("Analyze image");
  await submitted;
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByText("No analyses yet")).toBeVisible();
  release();
  await expect(rows).toHaveCount(1);
  expect((await list()).total).toBe(1);
  await page.getByRole("link", { name: "Image Analysis" }).click();
  await expect(page.locator(".ia-state")).toHaveText("Complete");
  await page.reload();
  await expect(page.locator(".ia-state")).toHaveText("Complete");
  expect(inference).toBe(1);
});

test("image session survives navigation and reload without duplicate jobs", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  const nav = (name: string) =>
    page.getByRole("link", { name, exact: true }).click();
  const list = async (): Promise<Listing> =>
    (await page.request.get("/api/history")).json();
  const before = (await list()).total;
  let runs = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/api/image/analyze") && req.method() === "POST")
      runs++;
  });
  await page.goto("/image");
  await page.locator('input[type="file"]').setInputFiles("../backend/road.png");
  const conf = page.getByLabel("Confidence threshold");
  const iou = page.getByLabel("IoU threshold");
  await conf.press("ArrowRight");
  await iou.press("ArrowLeft");
  await nav("Video Analysis");
  await nav("Image Analysis");
  await expect(page.getByText("road.png", { exact: true })).toBeVisible();
  await expect(conf).toHaveValue("0.2213");
  await expect(iou).toHaveValue("0.59");
  expect(runs).toBe(0);
  await click("Analyze image");
  const boxes = page.locator(".rv-box");
  await expect(boxes).toHaveCount(2);
  const first = (await list()).items[0].id;
  const filter = page.getByRole("checkbox", { name: /Longitudinal/ });
  await filter.uncheck();
  await click("Compare");
  const divider = page.getByLabel("Comparison divider");
  await divider.press("ArrowRight");
  await click("Zoom in");
  for (const name of [
    "Video Analysis",
    "Overview",
    "History",
    "Image Analysis",
  ]) {
    await nav(name);
    await nav("Image Analysis");
    await expect(filter).not.toBeChecked();
    await expect(divider).toHaveAttribute("aria-valuenow", "38");
    await expect(page.locator(".rv-stage")).toHaveAttribute(
      "data-zoomed",
      "true",
    );
  }
  await click("Boxes");
  await nav("History");
  await nav("Image Analysis");
  await expect(boxes).toHaveCount(0);
  await click("Boxes");
  await page.reload();
  await expect(boxes).toHaveCount(1);
  await expect(filter).not.toBeChecked();
  await click("Settings");
  await expect(conf).toHaveValue("0.2213");
  await expect(iou).toHaveValue("0.59");
  await click("Cancel");
  expect(runs).toBe(1);
  expect((await list()).total).toBe(before + 1);
  expect((await list()).items[0].id).toBe(first);
  await nav("History");
  await click("View road.png");
  await page.getByRole("link", { name: "Open in Image Analysis" }).click();
  await expect(boxes).toHaveCount(2);
  expect(runs).toBe(1);
  await click("Settings");
  await conf.press("End");
  await click("Apply & reanalyze");
  await expect(page).toHaveURL("/image");
  await expect(page.getByText("No detections", { exact: true })).toBeVisible();
  await nav("Video Analysis");
  await nav("Image Analysis");
  await expect(page.getByText("No detections", { exact: true })).toBeVisible();
  expect((await list()).total).toBe(before + 2);
  expect((await list()).items[0].id).not.toBe(first);
  await nav("History");
  await page.locator(".hs-actions .delete").first().click();
  await click("Delete result");
  await expect(page.locator(".hs-total")).toHaveText(String(before + 1));
  await nav("Image Analysis");
  await expect(button(page, "Browse files")).toBeVisible();
  await expect(conf).toHaveValue("1");
  await click("Reset");
  await click("Clear road");
  await click("Remove image");
  await page.reload();
  await expect(button(page, "Browse files")).toBeVisible();
  expect(runs).toBe(2);
});

test("reviewing History keeps in-flight image and video jobs intact", async ({
  page,
}) => {
  test.setTimeout(65000);
  const click = (name: string) => button(page, name).click();
  const nav = (name: string) =>
    page.getByRole("link", { name, exact: true }).click();
  const history = async (): Promise<Listing> =>
    (await page.request.get("/api/history")).json();
  const before = (await history()).total;
  const posts: string[] = [];
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      /\/(image\/analyze|video\/jobs)$/.test(r.url())
    )
      posts.push(r.url());
  });
  await page.goto("/image?sample=alligator");
  await click("Analyze image");
  await expect(page.locator(".ia-state")).toHaveText("Complete");
  await click("New image");
  await page
    .locator('input[type="file"][accept*="image/"]')
    .setInputFiles("../backend/road.png");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/image/analyze",
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  await click("Analyze image");
  await expect(page.locator(".ia-busy")).toBeVisible();
  await nav("History");
  await click("View alligator.png");
  await nav("Open in Image Analysis");
  await expect(button(page, "Return to image")).toBeVisible();
  const finished = page.waitForResponse("**/api/image/analyze");
  release();
  const response = await finished;
  expect(response.ok(), await response.text()).toBeTruthy();
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(sessionStorage.getItem("roadvision.image")!).id,
      ),
    )
    .toBe((await response.json()).id);
  await nav("Overview");
  await nav("Image Analysis");
  await expect(page.getByText("road.png", { exact: true })).toBeVisible();
  await expect(page.locator(".rv-box")).toHaveCount(2);
  expect(posts).toHaveLength(2);
  expect((await history()).total).toBe(before + 2);

  await nav("Video Analysis");
  await startVideo(page, "portrait.mp4");
  await expect(page.getByText("Video summary")).toBeVisible({ timeout: 15000 });
  await click("New video");
  await startVideo(page, "long.mp4");
  await expect(page.getByText("Analyzing frames")).toBeVisible();
  const session = () =>
    page.evaluate(() =>
      JSON.parse(sessionStorage.getItem("roadvision.video")!),
    );
  const active = (await session()).active;
  expect(active).toBeTruthy();
  await nav("History");
  await click("View portrait.mp4");
  await nav("Open in Video Analysis");
  await expect(button(page, "Return to video")).toBeVisible();
  await expect(page.locator(".vp-head")).toContainText("Frame 1 of 12");
  expect((await session()).active).toBe(active);
  await click("Return to video");
  await expect(page.getByText("Video summary")).toBeVisible({ timeout: 30000 });
  expect((await session()).job.id).toBe(active);
  await expect(page.locator(".vp-head")).toContainText("Frame 1 of 360");
  const after = await history();
  expect(after.total).toBe(before + 4);
  expect(after.items.filter((item) => item.id === active)).toHaveLength(1);
  expect(posts).toHaveLength(4);
});
