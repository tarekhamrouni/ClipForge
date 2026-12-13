import { test, expect } from "@playwright/test";
import { readdirSync } from "node:fs";
test("Pages serves APIs and legal routes and transcribes with the packaged decoder", async ({
  page,
  request,
}) => {
  test.skip(!process.env.PAGES);
  for (const path of ["privacy", "terms", "refunds", "support"]) {
    await page.goto("/" + path);
    await expect(page.locator("h1")).toBeVisible();
  }
  const billing = await request.post("/api/billing?action=status");
  expect(billing.status()).toBe(401);
  expect(billing.headers()["cache-control"]).toContain("no-store");
  const account = await request.delete("/api/account", { headers: { "X-ClipForge-Confirm": "DELETE" } });
  expect(account.status()).toBe(401);
  const worker = readdirSync("dist/assets").find((n) => /^speech\.worker-.*\.js$/.test(n));
  expect(worker).toBeTruthy();
  const words = await page.evaluate(async (url) => {
    const b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      await (await fetch("/Summit.mp4")).arrayBuffer(),
    );
    const worker = new Worker(url, { type: "module" });
    return new Promise<string>((resolve, reject) => {
      worker.onerror = (e) => reject(Error(e.message));
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error));
        if (data.words) {
          resolve(JSON.stringify(data.words));
          worker.terminate();
        }
      };
      worker.postMessage({ audio: b.getChannelData(0), language: "" });
    });
  }, "/assets/" + worker);
  expect(words).toMatch(/horizon|adventure|climbing/i);
});
test("real Whisper local inference", async ({ page }) => {
  test.skip(!!process.env.PAGES || !!process.env.PRODUCTION);
  page.on("console", (m) => console.log(m.text().slice(0, 200)));
  await page.goto("/");
  const words = await page.evaluate(async () => {
    const url = "/src/subtitles.ts";
    const { transcribe } = await import(url);
    const b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      await (await fetch("/Summit.mp4")).arrayBuffer(),
    );
    const statuses: string[] = [];
    const words = await transcribe(
      b,
      "",
      (status: string) => statuses.push(status),
      new AbortController().signal,
    );
    if (!statuses.some((s) => s.includes("(en)"))) throw Error(statuses.join(" "));
    return words;
  });
  console.log(words);
  expect(JSON.stringify(words)).toMatch(/horizon|adventure|climbing/i);
  expect(words[2].start).toBeGreaterThan(words[0].start);
});
