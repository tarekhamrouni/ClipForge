import { enterEditor } from "./editorAccount";
import { test, expect } from "@playwright/test";
test("library drags preserve video, timed effects and layers survive a reload", async ({ page }, info) => {
  test.setTimeout(40000);
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  await click("Start editing — Free");
  await enterEditor(page, true);
  await expect(page.locator(".emptyTimeline")).toBeVisible();
  await expect(page.locator(".lane")).toHaveCount(0);
  await page.getByLabel("Media files").setInputFiles("public/Summit.mp4");
  await expect(page.locator(".lane")).toHaveCount(1);
  const thumb = page.locator(".library img");
  await expect(thumb).toHaveAttribute("draggable", "false");
  await expect
    .poll(() => thumb.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([320, 320]);
  await click("Add layer");
  await expect(page.locator(".lane")).toHaveCount(2);
  await page
    .locator(".library button[draggable]")
    .dragTo(page.locator(".rail").last(), {
      sourcePosition: { x: 50, y: 45 },
      targetPosition: { x: 85, y: 16 },
    });
  await expect(page.locator(".strip")).toHaveCount(2);
  await expect(page.locator(".library img")).toHaveCount(1);
  await expect(page.locator(".strip").last()).toHaveAttribute("aria-label", "Select Summit.mp4");
  await click("Delete");
  await click("Remove empty layer");
  await page.screenshot({ path: info.outputPath("library.png") });
  await click("Effects");
  await page
    .getByRole("button", { name: "Blur", exact: true })
    .dragTo(page.locator(".strip").first(), { targetPosition: { x: 170, y: 15 } });
  const fx = page.locator(".strip.fx");
  await expect(fx).toHaveCount(1);
  await expect(page.locator(".lane")).toHaveCount(2);
  const start = Number(await page.getByLabel("Start (s) value").inputValue());
  expect(start).toBeCloseTo(2, 1);
  await expect(page.getByLabel("Duration (s) value")).toHaveValue("2");
  const trim = (await fx.locator("[data-edge=right]").boundingBox())!;
  await page.mouse.move(trim.x + 4, trim.y + 9);
  await page.mouse.down();
  await page.mouse.move(trim.x - 81, trim.y + 9, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByLabel("Duration (s) value")).toHaveValue("1");
  await page.screenshot({ path: info.outputPath("timed-effect.png") });
  await click("Save project");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(fx).toHaveCount(1);
  await expect(page.locator(".library img")).toHaveCount(1);
  await fx.click();
  await click("Remove effect");
  await expect(page.locator(".lane")).toHaveCount(1);
  await click("Undo");
  await expect(fx).toHaveCount(1);
});

test("portrait thumbnails have black margins and blur stays within its strip", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start editing — Free" }).click();
  await enterEditor(page);
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 180;
    canvas.height = 320;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 90, 320);
    ctx.fillStyle = "black";
    ctx.fillRect(90, 0, 90, 320);
    return canvas.toDataURL().split(",")[1];
  });
  await page.getByLabel("Media files").setInputFiles({
    name: "portrait.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
  });
  const samples = await page.locator(".library img").evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return [10, 80].map((x) => ctx.getImageData(x, 160, 1, 1).data[0]);
  });
  expect(samples[0]).toBeLessThan(10);
  expect(samples[1]).toBeGreaterThan(245);
  await page.getByRole("button", { name: "Effects", exact: true }).click();
  await page.getByRole("button", { name: "Blur", exact: true })
    .dragTo(page.locator(".strip").first(), { targetPosition: { x: 85, y: 15 } });
  const sample = () => page.locator(".screen canvas").evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext("2d")!.getImageData(Math.floor(canvas.width / 2) - 3, canvas.height / 2, 1, 1).data[0]);
  const seek = (x: number) => page.locator(".ruler").click({ position: { x, y: 12 } });
  await seek(25);
  await expect.poll(sample).toBeGreaterThan(230);
  const original = await sample();
  await seek(170);
  await expect.poll(sample).toBeLessThan(original - 30);
  await seek(340);
  await expect.poll(sample).toBeGreaterThan(230);
});

test("select, drag and edit several timeline segments with shortcuts", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Try sample project").click();
  await enterEditor(page);
  const strips = page.locator(".strip");
  const picked = page.locator(".strip[aria-pressed=true]");
  const press = (key: string) => page.keyboard.press(key);
  await expect(strips).toHaveCount(1);
  for (const x of [165, 340]) {
    await page.locator(".ruler").click({ position: { x, y: 10 } });
    await press("s");
  }
  await expect(strips).toHaveCount(3);
  await strips.first().click();
  await strips.last().click({ modifiers: ["Control"] });
  await expect(picked).toHaveCount(2);
  await expect(page.getByText("2 selected")).toBeVisible();
  const name = page.getByLabel("Project name");
  await name.focus();
  await press("Control+a");
  await expect(picked).toHaveCount(2);
  await name.blur();
  await strips.last().click({ modifiers: ["Control"] });
  await expect(picked).toHaveCount(1);
  await strips.last().click({ modifiers: ["Shift"] });
  await expect(picked).toHaveCount(3);
  await press("Escape");
  await expect(picked).toHaveCount(0);
  await press("Control+a");
  await expect(picked).toHaveCount(3);
  const positions = () => strips.evaluateAll((els) => els.map((el) => parseFloat((el as HTMLElement).style.left)));
  const before = await positions();
  const box = (await strips.first().boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 12, { steps: 4 });
  await page.mouse.up();
  const after = await positions();
  for (const [i, v] of after.entries()) expect(v - before[i]).toBeCloseTo(40, 0);
  await press("Control+z");
  expect(await positions()).toEqual(before);
  await press("Control+d");
  await expect(strips).toHaveCount(6);
  await expect(picked).toHaveCount(3);
  await press("Delete");
  await expect(strips).toHaveCount(3);
  await press("Control+z");
  await expect(strips).toHaveCount(6);
  await press("Control+y");
  await expect(strips).toHaveCount(3);
  await page.getByRole("button", { name: "Lock Layer 1" }).click();
  await press("Control+a");
  await expect(picked).toHaveCount(0);
  await press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
});
