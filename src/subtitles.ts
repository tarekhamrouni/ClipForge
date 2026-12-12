import { uid } from "./media";
import { type Word, type Project, local, end, time } from "./model";
export function group(words: Word[], max: number) {
  let segment = uid(),
    count = 0;
  return words.map((w, i) => {
    if (count >= max || (i && (w.start - words[i - 1].end > 400 || /[.!?]$/.test(words[i - 1].text)))) {
      segment = uid();
      count = 0;
    }
    count++;
    return { ...w, segment };
  });
}
function parse(s: string) {
  return (
    s
      .replace(",", ".")
      .split(":")
      .reduce((n, x) => n * 60 + Number(x), 0) * 1000
  );
}
export function readSubs(text: string) {
  const words: Word[] = [];
  for (const block of text.replaceAll("\r", "").split(/\n\s*\n/)) {
    const lines = block.split("\n"),
      i = lines.findIndex((s) => s.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->").map((s) => Math.round(parse(s.trim().split(" ")[0])));
    const label = lines
      .slice(i + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (a >= 0 && b > a && Number.isFinite(b) && label)
      words.push({ id: uid(), segment: uid(), text: label, start: a, end: b });
  }
  if (!words.length) throw Error("No valid subtitle cues");
  return words.sort((a, b) => a.start - b.start);
}
export function writeSubs(p: Project, vtt: boolean) {
  const fmt = (n: number) => {
    const s = String(Math.floor(n / 3600000)).padStart(2, "0") + ":" + time(n % 3600000);
    return vtt ? s : s.replace(".", ",");
  };
  return (
    (vtt ? "WEBVTT\n\n" : "") +
    p.clips
      .flatMap((c) =>
        c.words.map((w) => ({
          ...w,
          start: Math.max(c.start, local(c, w.start)),
          end: Math.min(end(c), local(c, w.end)),
        })),
      )
      .filter((w) => w.end > w.start)
      .sort((a, b) => a.start - b.start)
      .map((w, i) => [i + 1, fmt(w.start) + " --> " + fmt(w.end), w.text].join("\n"))
      .join("\n\n")
  );
}
export async function transcribe(
  buffer: AudioBuffer,
  language: string,
  progress: (s: string) => void,
  signal: AbortSignal,
) {
  const ctx = new OfflineAudioContext(1, Math.ceil(buffer.duration * 16000), 16000);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start();
  const audio = (await ctx.startRendering()).getChannelData(0);
  signal.throwIfAborted();
  const worker = new Worker(new URL("./speech.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<Word[]>((resolve, reject) => {
      signal.onabort = () => reject(Error("Transcription canceled"));
      worker.onerror = (e) => reject(Error(e.message));
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error));
        else if (data.status) progress(data.status);
        else resolve(data.words);
      };
      worker.postMessage({ audio, language }, [audio.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
