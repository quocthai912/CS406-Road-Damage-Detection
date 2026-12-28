import { test, expect } from "@playwright/test";

test("four routes, CTAs and sample identifiers", async ({ page }) => {
  await page.goto("/");
  const links = page.getByRole("navigation").getByRole("link");
  const titles = ["Overview", "Image Analysis", "Video Analysis", "History"];
  await expect(links).toHaveText(titles);
  for (const i of [1, 2, 3, 0]) {
    await links.nth(i).focus();
    await page.keyboard.press("Enter");
    await expect(links.nth(i)).toHaveAttribute("aria-current", "page");
    if (i) await expect(page.locator("h1")).toHaveText(titles[i]);
    await page.locator(".badge").click();
    await expect(page.locator("dt")).toHaveText([
      "Model",
      "Device",
      "Input size",
      "Classes",
      "Status",
    ]);
    await page.keyboard.press("Escape");
    await expect(page.locator(".badge")).toBeFocused();
  }
  for (const kind of ["image", "video"]) {
    await page.getByText("Analyze " + kind).click();
    await expect(page).toHaveURL("/" + kind);
    await page.goBack();
  }
  const ids = [
    "longitudinal",
    "transverse",
    "alligator",
    "other",
    "pothole",
    "clear",
  ];
  for (const [i, id] of ids.entries()) {
    await page.locator(".card").nth(i).click();
    await expect(page).toHaveURL("/image?sample=" + id);
    await page.goBack();
  }
});

test("connection loss, retry and outside dismissal", async ({ page }) => {
  await page.route("**/api/model/**", (route) => route.abort());
  await page.goto("/");
  const badge = page.locator(".badge");
  await expect(badge).toHaveText("Model offline");
  await badge.click();
  await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
  const retry = page.waitForRequest(
    (r) => r.url().endsWith("/retry") && r.method() === "POST",
  );
  await page.getByRole("button", { name: "Retry" }).click();
  await retry;
  await page.locator("h1").click();
  await expect(badge).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const [width, height] of [
  [1920, 1080],
  [1536, 864],
  [1366, 768],
  [1280, 720],
]) {
  test("real service " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const badge = page.getByRole("button", { name: "Model ready" });
    await expect(badge).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
      ]),
    ).toEqual([width, height]);
    await expect(page.locator(".card")).toHaveCount(6);
    await page.screenshot({ path: "../screenshots/MH01-" + width + ".png" });
    await badge.click();
    await page.mouse.move(0, 0);
    const panel = page.getByRole("dialog");
    await expect(panel).toBeVisible();
    const response = await page.request.get("/api/model/status");
    const data = await response.json();
    await expect(panel.locator("dd")).toHaveText([
      data.model,
      data.device,
      "640 × 640 px",
      "5",
      "Ready",
    ]);
    const bounds = await panel.boundingBox();
    expect(bounds!.y + bounds!.height).toBeLessThan(height);
    await page.screenshot({ path: "../screenshots/Model-" + width + ".png" });
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(badge).toBeFocused();
  });
}

test("loading and failed initialization keep navigation available", async ({
  page,
}) => {
  const { default: config } = await import("../../model.json", {
    with: { type: "json" },
  });
  let state = "loading";
  await page.route("**/api/model/**", (route) =>
    route.fulfill({
      json: {
        state,
        model: config.model,
        input_size: config.input_size,
        classes: config.labels.length,
        device: null,
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Loading model" }).click();
  await expect(page.getByText("Detecting…")).toBeVisible();
  state = "error";
  await expect(page.locator(".pill")).toHaveText("Error");
  state = "loading";
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".pill")).toHaveText("Loading");
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
});
