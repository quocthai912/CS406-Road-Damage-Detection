import { test, expect, type Download } from "@playwright/test";
import type { Analysis } from "../src/image/types";

async function contents(download: Download) {
  const chunks: BlobPart[] = [];
  for await (const chunk of await download.createReadStream())
    chunks.push(chunk);
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

test("downloads include all classes at native dimensions despite filters; failure and retry preserve results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const snap = (id: number) =>
    page.screenshot({ path: "../screenshots/b052/1366-" + id + ".png" });
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/image/analyze")) requests++;
  });
  await page.goto("/image");
  await page.locator("input[type=file]").setInputFiles("../backend/road.png");
  const response = page.waitForResponse((r) =>
    r.url().endsWith("/api/image/analyze"),
  );
  await page.getByRole("button", { name: "Analyze image" }).click();
  const result: Analysis = await (await response).json();
  const open = page.getByRole("button", { name: "Export results" });
  const dialog = page.getByRole("dialog", { name: "Export results" });
  const button = (name: string) => dialog.getByRole("button", { name });
  async function get(name: string) {
    const event = page.waitForEvent("download");
    await button(name).click();
    const download = await event;
    await expect(
      page.getByText("Download started · " + download.suggestedFilename()),
    ).toBeVisible();
    return contents(download);
  }
  await open.click();
  await expect(
    dialog.getByText("Display filters do not affect exports.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Boxes" }).click();
  await page.locator("label").filter({ hasText: "Longitudinal crack" }).click();
  expect(result.detections.some((d) => d.class_id === 0)).toBe(true);
  await expect(page.locator(".ia-metrics strong").first()).toHaveText(
    String(result.detections.filter((d) => d.class_id !== 0).length),
  );
  await open.click();
  await expect(dialog).toContainText(
    `All classes · ${result.detections.length} detections`,
  );
  await dialog.getByText("Detection data").click();
  const csv = new TextDecoder().decode(await get("Download CSV"));
  expect(csv.trim().split("\r\n")).toEqual([
    "detection_id,class_id,class_name,confidence,x1,y1,x2,y2",
    ...result.detections.map((d) =>
      [d.id, d.class_id, d.class_name, d.confidence, ...d.box].join(","),
    ),
  ]);
  await open.click();
  await dialog.getByText("Analysis report").click();
  const pdf = await get("Download PDF");
  expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  await open.click();
  await dialog.getByText("Annotated image").click();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      HTMLCanvasElement.prototype.toBlob = original;
      window.addEventListener("fail-export", () => callback(null), {
        once: true,
      });
    };
  });
  await button("Download PNG").click();
  await expect(button("Preparing PNG…")).toBeDisabled();
  await expect(dialog.getByRole("radio").first()).toBeDisabled();
  await expect(page.getByText(/Download started/)).toHaveCount(0);
  await snap(17);
  await page.evaluate(() => window.dispatchEvent(new Event("fail-export")));
  await expect(dialog.getByRole("alert")).toContainText("Export failed");
  await expect(page.getByText(/Download started/)).toHaveCount(0);
  await snap(19);
  const png = await get("Retry export");
  await snap(18);
  const view = new DataView(png.buffer);
  expect(view.getUint32(0)).toBe(0x89504e47);
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([
    result.image.width,
    result.image.height,
  ]);
  expect(requests).toBe(1);
});
