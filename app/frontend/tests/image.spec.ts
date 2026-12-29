import { test, expect, type Page } from "@playwright/test";

function countRequests(page: Page) {
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/image/analyze")) requests++;
  });
  return () => requests;
}
const open = async (page: Page) => {
  await page.goto("/image");
  await expect(page.getByText("Model ready")).toBeVisible();
};
const upload = async (page: Page) => {
  await page.locator("input[type=file]").setInputFiles("../backend/road.png");
  await expect(page.getByText("1672 × 941 px")).toBeVisible();
};
for (const [width, height] of [
  [1366, 768],
  [1280, 720],
  [1536, 864],
  [1920, 1080],
]) {
  test("real analysis and viewer at " + width, async ({ page }) => {
    const count = countRequests(page);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const snap = async (id: number) => {
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      for (const tag of await page.locator(".rv-tag").all()) {
        const pct = await tag.innerText();
        expect(pct).toMatch(/^\d{1,3}%$/);
        const box = tag.locator("..");
        expect(await box.getAttribute("title")).toMatch(
          new RegExp("^.+ " + pct + "$"),
        );
      }
      await page.screenshot({
        path: "../screenshots/b052/" + width + "-" + id + ".png",
      });
    };
    await page.setViewportSize({ width, height });
    await open(page);
    await snap(1);
    await upload(page);
    await snap(4);
    expect(count()).toBe(0);
    await button("Analyze image").click();
    const boxes = page.locator(".rv-box");
    await expect(boxes).toHaveCount(2);
    await snap(6);
    const time = await page.locator(".ia-metrics strong").last().innerText();
    await button("Compare").click();
    const slider = page.getByRole("slider");
    await slider.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuenow", "38");
    await snap(7);
    await slider.press("End");
    await slider.press("ArrowLeft");
    await expect(page.locator(".rv-tag")).toHaveCount(0);
    await button("Compare").click();
    const rows = page.locator(".ia-items button");
    await boxes.first().hover();
    await expect(rows.first()).toHaveClass(/highlight/);
    await rows.first().hover();
    await expect(boxes.last()).toHaveCSS("opacity", "0.38");
    await rows.first().click();
    await expect(page.locator(".ia-detail canvas")).toBeVisible();
    await snap(8);
    await button("Next detection").click();
    await expect(boxes.last()).toHaveAttribute("aria-pressed", "true");
    await button("Back to results").click();
    await boxes.first().click();
    await button("Close details").click();
    await page.getByRole("checkbox", { name: /Longitudinal/ }).uncheck();
    await expect(rows).toHaveCount(1);
    await expect(boxes).toHaveCount(1);
    await snap(9);
    await button("Show all").click();
    await button("Zoom in").click();
    const stage = page.locator(".rv-stage");
    const rect = (await stage.boundingBox())!;
    const x = rect.x + rect.width * 0.4,
      y = rect.y + rect.height * 0.4;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 45, y + 20, { steps: 4 });
    await page.mouse.up();
    await snap(10);
    await button("Fit").click();
    await button("Boxes").click();
    await expect(boxes).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    await snap(11);
    await button("Boxes").click();
    await button("Full screen").click();
    await expect(page.locator(".rv-exit")).toBeVisible();
    await snap(12);
    await page.keyboard.press("Escape");
    await expect(page.locator(".rv-exit")).toHaveCount(0);
    await button("Settings").click();
    const conf = page.getByRole("slider", { name: "Confidence threshold" });
    await conf.press("End");
    await snap(13);
    await button("Cancel").click();
    await button("Hide all").click();
    await expect(page.locator(".ia-metrics strong").nth(1)).toHaveText("—");
    await expect(page.locator(".ia-metrics strong").last()).toHaveText(time);
    await snap(15);
    await button("Show all classes").click();
    await button("Export results").click();
    await snap(16);
    await page.keyboard.press("Escape");
    expect(count()).toBe(1);
    await button("Settings").click();
    await expect(conf).toHaveValue("0.2212");
    await conf.press("End");
    await button("Apply & reanalyze").click();
    await expect(
      page.getByText("No detections", { exact: true }),
    ).toBeVisible();
    await snap(14);
    expect(count()).toBe(2);
  });
}
test("all samples from both screens wait for Analyze image", async ({
  page,
}) => {
  const count = countRequests(page);
  const ids = [
    "longitudinal",
    "transverse",
    "alligator",
    "other",
    "pothole",
    "clear",
  ];
  for (const start of ["/", "/image"]) {
    for (const [i, id] of ids.entries()) {
      await page.goto(start);
      await expect(page.getByText("Model ready")).toBeVisible();
      const before = count();
      if (start === "/image") {
        await page.getByRole("button", { name: "New image" }).click();
      }
      await page.locator(".card").nth(i).click();
      await expect(page.getByText(id + ".png", { exact: true })).toBeVisible();
      await expect(page.getByText("Ready to analyze")).toBeVisible();
      expect(count()).toBe(before);
      await page.getByRole("button", { name: "Analyze image" }).click();
      await expect(page.getByText("Complete", { exact: true })).toBeVisible();
      expect(count()).toBe(before + 1);
    }
  }
});

test("square image projection, label placement and resize at DPR 2", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 2,
  });
  try {
    const result = page.waitForResponse((r) =>
      r.url().endsWith("/api/image/analyze"),
    );
    await page.goto("/image?sample=longitudinal");
    await page.getByRole("button", { name: "Analyze image" }).click();
    const data = await (await result).json();
    const stage = page.locator(".rv-stage");
    const boxes = page.locator(".rv-box");
    await expect(boxes).toHaveCount(data.detections.length);
    for (const [width, height] of [
      [1366, 768],
      [1920, 1080],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      const rect = (await stage.boundingBox())!;
      await expect(stage.locator("canvas")).toHaveAttribute(
        "width",
        String(Math.round(rect.width * 2)),
      );
      const scale = Math.min(
        rect.width / data.image.width,
        rect.height / data.image.height,
      );
      const tags = await page
        .locator(".rv-tag")
        .evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().toJSON()),
        );
      for (const [i, tag] of tags.entries()) {
        const [x, y] = data.detections[i].box;
        const box = (await boxes.nth(i).boundingBox())!;
        expect(
          Math.abs(
            box.x -
              rect.x -
              (rect.width - data.image.width * scale) / 2 -
              x * scale,
          ),
        ).toBeLessThan(0.1);
        expect(
          Math.abs(
            box.y -
              rect.y -
              (rect.height - data.image.height * scale) / 2 -
              y * scale,
          ),
        ).toBeLessThan(0.1);
        expect(tag.right).toBeLessThanOrEqual(rect.x + rect.width + 0.1);
        for (const prior of tags.slice(0, i))
          expect(
            tag.left >= prior.right ||
              tag.right <= prior.left ||
              tag.top >= prior.bottom - 0.2 ||
              tag.bottom <= prior.top + 0.2,
          ).toBeTruthy();
      }
    }
  } finally {
    await page.close();
  }
});

test("browser controls leave room for the page and centered comparison handle", async ({
  page,
}) => {
  const sizes = [
    [1906, 915],
    [1536, 704],
    [1366, 608],
    [1280, 560],
  ];
  async function checkFit(compare = false) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.scrollHeight,
        ]),
      ).toEqual([width, height]);
      if (compare) {
        const divider = page.getByRole("slider", {
          name: "Comparison divider",
        });
        await divider.press("ArrowRight");
        const line = (await divider.boundingBox())!;
        const handle = (await divider.locator("span").boundingBox())!;
        expect(
          Math.abs(handle.x + handle.width / 2 - line.x - line.width / 2),
        ).toBeLessThan(0.1);
        expect(
          Math.abs(handle.y + handle.height / 2 - line.y - line.height / 2),
        ).toBeLessThan(0.1);
      }
    }
  }
  for (const path of ["/", "/video", "/history", "/image"]) {
    await page.goto(path);
    await expect(page.getByText("Model ready")).toBeVisible();
    await checkFit();
  }
  await upload(page);
  await checkFit();
  await page.getByRole("button", { name: "Analyze image" }).click();
  await page.getByRole("button", { name: "Compare" }).click();
  await checkFit(true);
});
