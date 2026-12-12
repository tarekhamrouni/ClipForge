import { test, expect } from "@playwright/test";
test("real Whisper local inference", async ({ page }) => {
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
