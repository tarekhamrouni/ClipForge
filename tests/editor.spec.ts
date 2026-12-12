import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
test("landing and sample", async ({ page }, info) => {
  await page.goto("/");
  await page.waitForTimeout(1100);
  await page.screenshot({ path: info.outputPath("desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("mobile.png") });
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByText("Try sample project").click();
  await page.getByRole("button", { name: "Captions", exact: true }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: info.outputPath("sample.png") });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
});
test("real import trim split captions render download and reopen", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 10000 });
  await click("Start editing — Free");
  await page.getByLabel("Media files").setInputFiles("public/Summit.mp4");
  await expect(page.locator(".strip")).toHaveCount(1);
  await click("Captions");
  await page
    .getByLabel("Import subtitles")
    .setInputFiles({
      name: "speech.srt",
      mimeType: "text/plain",
      buffer: Buffer.from("1\n00:00:00,000 --> 00:00:01,500\nFIRE\n\n2\n00:00:02,000 --> 00:00:04,000\nNEXT"),
    });
  await expect(page.locator(".cue")).toHaveCount(2);
  await click("Templates");
  await click("Neon");
  const rect = (await page.locator("[data-edge=right]").boundingBox())!;
  await page.mouse.move(rect.x + 3, rect.y + 10);
  await page.mouse.down();
  await page.mouse.move(rect.x - 360, rect.y + 10, { steps: 10 });
  await page.mouse.up();
  await page.locator(".ruler").click({ position: { x: 170, y: 12 } });
  await click("Split");
  await expect(page.locator(".strip")).toHaveCount(2);
  await click("Export video");
  await page.getByLabel("Short edge").selectOption("480");
  await click("Start export");
  await expect(page.getByText("Download video")).toBeVisible({ timeout: 60000 });
  const download = page.waitForEvent("download");
  await click("Download video");
  const output = info.outputPath("result.mp4");
  await (await download).saveAs(output);
  const streams = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", output], { encoding: "utf8" }),
  ).streams;
  const [v, a] = streams;
  expect(v.width).toBe(480);
  expect(v.codec_name).toBe("h264");
  expect(a.codec_name).toBe("aac");
  expect(+v.duration).toBeGreaterThan(3.9);
  expect(+v.duration).toBeLessThan(4.4);
  expect(Math.abs(v.duration - a.duration)).toBeLessThan(0.06);
  const frame = execFileSync(
    "ffmpeg",
    ["-v", "error", "-ss", "0.6", "-i", output, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
    { maxBuffer: 3000000 },
  );
  let green = 0;
  for (let i = 0; i < frame.length; i += 3)
    if (frame[i] < 145 && frame[i + 1] > 200 && frame[i + 2] < 175) green++;
  expect(green).toBeGreaterThan(100);
  await click("Close");
  await click("Save project");
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".strip")).toHaveCount(2);
  expect(errors).toEqual([]);
});
test("auto detect, remove silence, add title and export WebM", async ({ page }, info) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 15000 });
  await click("Start editing — Free");
  await page.getByLabel("Media files").setInputFiles("public/Summit.mp4");
  await expect(page.locator(".strip")).toHaveCount(1);
  await click("Captions");
  await click("Generate Auto Captions");
  await expect(page.locator(".cue").first()).toBeVisible({ timeout: 60000 });
  expect(await page.locator(".cue").count()).toBeGreaterThan(5);
  await click("Audio");
  await page.getByRole("button", { name: /Remove [1-9] / }).click({ timeout: 5000 });
  expect(await page.locator(".strip").count()).toBeGreaterThan(1);
  await click("Text");
  await click("Title");
  await page.getByLabel("Title", { exact: true }).fill("MOUNTAINS");
  await page.getByLabel("Ratio", { exact: true }).selectOption("1:1");
  await click("Export video");
  await page.getByLabel("Format").selectOption("WebM");
  await page.getByLabel("Short edge").selectOption("480");
  await click("Start export");
  await expect(page.getByText("Download video")).toBeVisible({ timeout: 60000 });
  const download = page.waitForEvent("download");
  await click("Download video");
  const output = info.outputPath("speech.webm");
  await (await download).saveAs(output);
  const { streams, format } = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", output], {
      encoding: "utf8",
    }),
  );
  expect(streams[0].height).toBe(480);
  expect(streams[0].width).toBe(480);
  expect(streams[1].codec_name).toBe("opus");
  expect(+format.duration).toBeLessThan(8);
});
test("project backup restores media, captions, and edits independently", async ({ page }, info) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 10000 });
  await click("Try sample project");
  await click("Overlays");
  await click("+ Circle");
  await click("Projects");
  const downloading = page.waitForEvent("download");
  await click("Back up project");
  const path = info.outputPath("archive.clipforge");
  await (await downloading).saveAs(path);
  await page.getByLabel("Import project").setInputFiles(path);
  await expect(page.locator(".projects article")).toHaveCount(2);
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.locator(".projects article")).toHaveCount(1);
  await click("Chase the horizon");
  await expect(page.locator(".strip")).toHaveCount(2);
  await expect(page.locator(".cue")).toHaveCount(13);
});
