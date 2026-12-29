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
    await page
      .locator('input[type="file"]')
      .setInputFiles("../screenshots/b053/" + file);
    await click("Analyze video");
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
});
