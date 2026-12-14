import { enterEditor } from "./editorAccount";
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
  await enterEditor(page, true);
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
  await enterEditor(page);
  await page.getByLabel("Media files").setInputFiles("public/Summit.mp4");
  await expect(page.locator(".strip")).toHaveCount(1);
  await click("Captions");
  await page.getByLabel("Import subtitles").setInputFiles({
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
  await expect(page.getByLabel("Short edge")).toHaveValue("720");
  await page.getByLabel("Short edge").selectOption("480");
  await expect(page.getByLabel("Short edge").locator("option")).toHaveText(["480", "720", "1080 · Premium", "1440 · Premium", "2160 · Premium"]);
  await expect(page.getByLabel("Frame rate").locator("option")).toHaveText(["24", "25", "30", "60 · Premium"]);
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
  expect(v.r_frame_rate).toBe("30/1");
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
  // Inspect the orange mark in two decoded MP4 frames along the diagonal path.
  for (const t of [0.6, 3]) {
    const pixels = t === 0.6 ? frame : execFileSync(
      "ffmpeg",
      ["-v", "error", "-ss", String(t), "-i", output, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
      { maxBuffer: 3000000 },
    );
    const left = Math.round(15 + (480 - 126) * (1 - t / 7));
    const top = Math.round(15 + (v.height - 58) * (1 - t / 11));
    let orange = 0;
    for (let y = top; y < top + 30; y++)
      for (let x = left - 6; x < left + 32; x++) {
        const i = (y * 480 + x) * 3;
        if (pixels[i] > 175 && pixels[i + 1] < 170 && pixels[i + 2] < 95) orange++;
      }
    expect(orange).toBeGreaterThan(30);
  }
  await click("Close");
  await click("Save project");
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".strip")).toHaveCount(2);
  expect(errors).toEqual([]);
});
test("premium gate, remove silence, add title and export WebM", async ({ page }, info) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 15000 });
  await click("Start editing — Free");
  await enterEditor(page);
  await page.getByLabel("Media files").setInputFiles("public/Summit.mp4");
  await expect(page.locator(".strip")).toHaveCount(1);
  await click("Captions");
  await click("Generate Auto Captions");
  await expect(page.getByRole("dialog")).toContainText("$10");
  await expect(page.locator(".cue")).toHaveCount(0);
  await click("Continue free");
  await click("Audio");
  await page.getByRole("button", { name: /Remove [1-9] / }).click({ timeout: 5000 });
  expect(await page.locator(".strip").count()).toBeGreaterThan(1);
  await click("Text");
  await click("Title");
  await page.getByLabel("Title", { exact: true }).fill("MOUNTAINS");
  await page.getByLabel("Ratio", { exact: true }).selectOption("1:1");
  await click("Export video");
  await page.getByLabel("Format").selectOption("WebM");
  await page.getByLabel("Short edge").selectOption("720");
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
  expect(streams[0].height).toBe(720);
  expect(streams[0].width).toBe(720);
  expect(streams[1].codec_name).toBe("opus");
  expect(+format.duration).toBeLessThan(8);
});
test("project backup restores media, captions, and edits independently", async ({ page }, info) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 10000 });
  await click("Try sample project");
  await enterEditor(page);
  await click("Overlays");
  await click("+ Circle");
  await click("Projects");
  const downloading = page.waitForEvent("download");
  await click("Back up project");
  const path = info.outputPath("archive.clipforge");
  const backup = await downloading;
  expect(backup.suggestedFilename()).toMatch(/\.cutflint$/);
  // Reopen under the old extension to exercise compatibility.
  await backup.saveAs(path);
  await page.getByLabel("Import project").setInputFiles(path);
  await expect(page.locator(".projects article")).toHaveCount(2);
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.locator(".projects article")).toHaveCount(1);
  await click("Chase the horizon");
  await expect(page.locator(".strip")).toHaveCount(2);
  await expect(page.locator(".cue")).toHaveCount(13);
});

test("resize workspace and navigate account screens", async ({ page }) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 8000 });
  await click("Log in");
  await click("Create account");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
  await click("Back to login");
  await click("Forgot password?");
  await click("Close");
  await click("Try sample project");
  await enterEditor(page);
  const handle = page.getByRole("separator", { name: "Resize timeline" });
  const box = (await handle.boundingBox())!;
  const original = Number(await handle.getAttribute("aria-valuenow"));
  await page.mouse.move(box.x + 320, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y - 66, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", String(original + 70));
  const tools = page.getByRole("separator", { name: "Resize tools" });
  await tools.press("ArrowRight");
  await expect(tools).toHaveAttribute("aria-valuenow", "278");
  await page.reload();
  await expect(handle).toHaveAttribute("aria-valuenow", String(original + 70));
  await expect(tools).toHaveAttribute("aria-valuenow", "278");
  await click("Export video");
  await click("Remove watermark");
  await click("Continue free");
  await expect(page.locator("dialog")).toHaveCount(0);
});
test("free account required for projects and premium settings prompt for upgrade", async ({ page }) => {
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  await click("My projects");
  await expect(page.locator(".dashboard")).toHaveCount(0);
  await click("Close");
  await click("Try sample project");
  await enterEditor(page);
  await click("Export video");
  for (const [label, value] of [["Short edge", "1080"], ["Frame rate", "60"], ["Quality", "High"]]) {
    await page.getByLabel(label, { exact: true }).selectOption(value);
    await expect(page.getByText("Upgrade to export")).toBeVisible();
    await expect(page.getByText("Start export")).toHaveCount(0);
    await click("Use free settings");
  }
  await page.getByLabel("Bitrate value").fill("10");
  await expect(page.getByText("Start export")).toBeEnabled();
  await page.getByLabel("Bitrate value").fill("11");
  await click("Upgrade to export");
  await expect(page.getByRole("dialog")).toContainText("$10");
});
test("premium can choose High and 60 fps", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Try sample project").click();
  await enterEditor(page, false, true);
  await page.getByRole("button", { name: "Export video" }).click();
  await page.getByLabel("Frame rate").selectOption("60");
  await page.getByLabel("Quality", { exact: true }).selectOption("High");
  await page.getByLabel("Short edge").selectOption("2160");
  await expect(page.getByLabel("Bitrate value")).toHaveValue("16");
  await expect(page.getByText("Start export")).toBeEnabled();
});
test("homepage demo loads only on interaction and can play, pause and seek", async ({ page }) => {
  const clips: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith(".mp4")) clips.push(r.url()); });
  await page.goto("/");
  const video = page.getByLabel("Mountain adventure example");
  await expect(video).toBeVisible();
  await expect(video).toHaveAttribute("poster", "/summit-poster.webp");
  expect(clips).toHaveLength(0);
  await page.getByRole("button", { name: "Play demo" }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(1.1);
  await page.getByRole("button", { name: "Pause demo" }).click();
  await page.getByLabel("Demo position").fill("3400");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(3.4, 1);
  expect(clips.length).toBeGreaterThan(0);
});
