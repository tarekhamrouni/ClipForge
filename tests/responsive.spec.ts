import { enterEditor } from "./editorAccount";
import { expect, test } from "@playwright/test";

test("workspace fits browser sizes without changing browser zoom", async ({ page }, info) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  await click("Try sample project");
  await enterEditor(page, true);
  await expect(page.locator(".strip").first()).toBeVisible();
  for (const [width, height] of [
    [1920, 920],
    [1366, 650],
    [1024, 600],
    [1000, 500],
    [900, 540],
    [768, 1024],
    [667, 375],
    [640, 360],
    [600, 440],
    [430, 932],
    [390, 740],
    [375, 667],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".editor")).toHaveCSS("width", width + "px");
    if (width < 1000) {
      await click("Project options");
      await expect(page.getByLabel("Project name")).toBeVisible();
      await click("Project options");
      await click("Properties");
      await expect(page.locator("aside").last()).toBeVisible();
    }
    await click("Captions");
    await expect(page.locator("aside").first()).toBeVisible();
    if ([1024, 768, 390].includes(width))
      await page.screenshot({ path: info.outputPath("captions" + width + ".png") });
    const check = () =>
      page.evaluate(() => {
        const bad: string[] = [];
        for (const el of document.querySelectorAll(
          "body,.editor,.editor header,.preview,.controls,.timeline,.bar,.stage,.editor aside,.editor main,.screen",
        )) {
          const r = el.getBoundingClientRect();
          if (!r.width) continue;
          if (
            r.left < -1 ||
            r.right > innerWidth + 1 ||
            r.top < -1 ||
            r.bottom > innerHeight + 1 ||
            el.scrollWidth > el.clientWidth + 1
          )
            bad.push(
              [innerWidth, el.className || el.tagName, r.x, r.y, r.width, r.height, el.scrollWidth].join(" "),
            );
        }
        return bad;
      });
    expect.soft(await check()).toEqual([]);
    if (width < 640) await click("Timeline");
    await click("Fit timeline");
    await expect(page.locator(".screen")).toBeVisible();
    await expect(page.locator(".timeline")).toBeInViewport({ ratio: 0.99 });
    await expect
      .poll(() => page.locator(".scroll").evaluate((e) => e.scrollWidth - e.clientWidth), { timeout: 1500 })
      .toBeLessThanOrEqual(1);
    expect.soft(await check()).toEqual([]);
    if ([667, 390, 320].includes(width))
      await page.screenshot({ path: info.outputPath("timeline" + width + ".png") });
    if (width >= 640 && width < 1000) await click("Captions");
  }
  await click("Export video");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Bitrate value").fill("22");
  await click("Bitrate guide");
  await expect(page.getByText("15–22 Mbps")).toBeVisible();
  await expect(page.locator("#bitrateGuide tbody tr")).toHaveCount(5);
  expect(await page.locator("dialog").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await click("Bitrate guide");
  await expect(page.locator("#bitrateGuide")).toBeHidden();
  await expect(page.getByLabel("Bitrate value")).toHaveValue("22");
});
