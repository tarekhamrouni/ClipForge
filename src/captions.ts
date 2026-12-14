import { type Word, type Style, style, clamp } from "./model";
export const modes = ["Single Word", "Karaoke", "Progressive", "Highlight", "Two-Line", "Bouncing Word"];
export const motions = [
  "None",
  "Pop",
  "Bounce",
  "Fade",
  "Slide up",
  "Slide down",
  "Zoom",
  "Shake",
  "Elastic",
  "Typewriter",
];
const variants: Record<string, Partial<Style>> = {
  "Viral Pop": {},
  Neon: { active: "#57ff84", shadow: 0.34, motion: "Elastic" },
  "Clean Minimal": {
    font: "Inter Variable",
    size: 6,
    upper: false,
    weight: 600,
    active: "#ffffff",
    motion: "Fade",
    outline: 0,
  },
  Podcast: { mode: "Two-Line", weight: 900, font: "Inter Variable", active: "#ff9553", size: 8 },
  Cinematic: { font: "Georgia", upper: false, active: "#fff0cc", motion: "Slide up", spacing: 0.05 },
  Street: { active: "#ff5834", motion: "Shake", outline: 0.1, size: 12 },
  Karaoke: { mode: "Karaoke", active: "#73e5ff", past: "#ad84ff", motion: "None" },
  "Single Word": { mode: "Single Word", size: 16, active: "#ffffff", enter: "Pop", exit: "Zoom" },
  Luxury: { font: "Georgia", active: "#eec066", spacing: 0.07, motion: "Fade" },
  Bubble: { bg: "#8045ed", alpha: 95, radius: 36, active: "#fff4bc", outline: 0, motion: "Bounce", size: 8 },
  Gaming: { mode: "Bouncing Word", active: "#87ff00", intensity: 45, outline: 0.09 },
  Impact: { size: 15, outline: 0.13, active: "#ff4433", motion: "Zoom" },
  Documentary: {
    font: "Arial",
    size: 6,
    upper: false,
    alpha: 70,
    active: "#ffffff",
    motion: "None",
    radius: 2,
  },
  Gradient: { active: "#ff64ac", motion: "Slide down" },
  Creator: {
    mode: "Progressive",
    font: "Inter Variable",
    weight: 900,
    active: "#c398ff",
    motion: "Pop",
    size: 8,
  },
};
export const presets = Object.entries(variants).map(([preset, v]) => ({ ...style, ...v, preset }));
export const sampleWords = [
  "Chase",
  "the",
  "horizon",
  "Every",
  "great",
  "adventure",
  "begins",
  "with",
  "a",
  "single",
  "step",
  "Keep",
  "climbing",
].map((text, i) => {
  const start = [120, 500, 680, 2490, 2820, 3130, 3730, 4060, 4230, 4310, 4870, 6510, 6860][i];
  const end = [500, 680, 1440, 2820, 3130, 3730, 4060, 4230, 4310, 4870, 5400, 6730, 7500][i];
  return {
    text,
    start,
    end,
    segment: String(i < 3 ? 0 : i < 6 ? 1 : i < 9 ? 2 : i < 11 ? 3 : 4),
    id: String(i),
  };
});
// Edits replace the words array. Cache per revision and let discarded history be collected.
const captionsByRevision = new WeakMap<Word[], { ordered: boolean; ends: number[]; segments: Map<string, Word[]> }>();
function indexWords(words: Word[]) {
  const cached = captionsByRevision.get(words);
  if (cached) return cached;
  const segments = new Map<string, Word[]>();
  const ends: number[] = [];
  let latest = -Infinity;
  for (const word of words) {
    latest = Math.max(latest, word.end);
    ends.push(latest);
    const group = segments.get(word.segment);
    if (group) group.push(word);
    else segments.set(word.segment, [word]);
  }
  const ordered = words.every((word, i) => !i || words[i - 1].start <= word.start);
  const index = { ordered, ends, segments };
  captionsByRevision.set(words, index);
  return index;
}
export function activeWord(words: Word[], t: number) {
  if (words.length < 32) return words.find((w) => w.start <= t && t < w.end);
  // Find the first interval that hasn't ended, including overlapping cues.
  const { ends, ordered } = indexWords(words);
  if (!ordered) return words.find((w) => w.start <= t && t < w.end);
  let lo = 0, hi = ends.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ends[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  const word = words[lo];
  return word && word.start <= t ? word : undefined;
}
export function visible(words: Word[], t: number, mode: string) {
  const active = activeWord(words, t);
  if (!active) return [];
  if (mode === "Single Word") return [active];
  const group = indexWords(words).segments.get(active.segment)!;
  return mode === "Progressive" ? group.filter((w) => w.start <= t) : group;
}
type C = CanvasRenderingContext2D;
function motion(ctx: C, name: string, f: number, s: Style, size: number, label: string) {
  const k = s.intensity / 100,
    d = 1 - f;
  let scale = 1;
  switch (name) {
    case "Fade":
      ctx.globalAlpha *= f;
      break;
    case "Zoom":
      scale = 0.4 + 0.6 * f;
      break;
    case "Pop":
      scale = 1 + k * d;
      break;
    case "Bounce":
      scale = 1 + k * Math.sin(f * Math.PI);
      break;
    case "Elastic":
      scale = 1 - k * d * Math.cos(12 * f);
      break;
    case "Shake":
      ctx.translate(k * size * d * Math.sin(20 * f), 0);
      break;
    case "Slide up":
    case "Slide down":
      ctx.translate(0, size * d * k * 3 * (name === "Slide up" ? 1 : -1));
      break;
    case "Typewriter":
      return Array.from(label)
        .slice(0, Math.ceil(f * Array.from(label).length))
        .join("");
  }
  ctx.scale(scale, scale);
  return label;
}
export function drawWords(ctx: C, words: Word[], t: number, s: Style, title = false) {
  const show = visible(words, t, s.mode);
  if (!show.length) return;
  ctx.save();
  const { width: w, height: h } = ctx.canvas,
    u = Math.min(w, h),
    size = (u * s.size) / 100,
    limit = (w * s.width) / 100;
  ctx.translate((w * s.x) / 100, (h * s.y) / 100);
  ctx.font = s.weight + " " + size + 'px "' + s.font + '"';
  ctx.letterSpacing = size * s.spacing + "px";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const gap = size * 0.26;
  const parts = show.map((word) => {
    const label = s.upper ? word.text.toUpperCase() : word.text;
    return { word, label, width: ctx.measureText(label).width };
  });
  const total = parts.reduce((sum, v) => sum + v.width + gap, 0) - gap;
  const count =
    s.mode === "Two-Line"
      ? Math.min(parts.length, 2)
      : Math.min(parts.length, s.lines, Math.ceil(total / limit) || 1);
  const lines = Array.from({ length: count }, (_, i) =>
    parts.slice(Math.ceil((i * parts.length) / count), Math.ceil(((i + 1) * parts.length) / count)),
  );
  const widths = lines.map((row) => row.reduce((sum, v) => sum + v.width + gap, 0) - gap);
  const scale = Math.min(1, limit / Math.max(...widths, 1));
  ctx.scale(scale, scale);
  const box = Math.min(limit / scale, Math.max(...widths));
  const first = show[0],
    last = show[show.length - 1];
  const phase = (n: number) => clamp(n / s.ms, 0, 1);
  if (s.enter !== "Typewriter") motion(ctx, s.enter, phase(t - first.start), s, size, "");
  if (s.exit !== "Typewriter") motion(ctx, s.exit, phase(last.end - t), s, size, "");
  if (s.alpha) {
    ctx.save();
    ctx.globalAlpha *= s.alpha / 100;
    ctx.fillStyle = s.bg;
    ctx.beginPath();
    const bh = size * (lines.length * s.line + 0.24);
    ctx.roundRect(-box / 2 - gap, -bh / 2, box + 2 * gap, bh, (s.radius * u) / 720);
    ctx.fill();
    ctx.restore();
  }
  lines.forEach((row, i) => {
    const rtl = /[\u0600-\u06ff]/.test(row[0].label);
    let x =
      s.align === "left"
        ? -limit / scale / 2
        : s.align === "right"
          ? limit / scale / 2 - widths[i]
          : -widths[i] / 2;
    for (const { word, label, width } of rtl ? [...row].reverse() : row) {
      const active = !title && t >= word.start && t < word.end;
      ctx.save();
      ctx.translate(x + width / 2, (i - (lines.length - 1) / 2) * size * s.line);
      let str = label;
      if (active)
        str = motion(
          ctx,
          s.mode === "Bouncing Word" ? "Bounce" : s.motion,
          phase(t - word.start),
          s,
          size,
          str,
        );
      if (s.enter === "Typewriter" || s.exit === "Typewriter")
        str = motion(
          ctx,
          "Typewriter",
          Math.min(
            s.enter === "Typewriter" ? phase(t - first.start) : 1,
            s.exit === "Typewriter" ? phase(last.end - t) : 1,
          ),
          s,
          size,
          str,
        );
      ctx.fillStyle = active ? s.active : s.mode === "Karaoke" && t >= word.end ? s.past : s.color;
      if (active && s.preset === "Gradient") {
        const g = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
        g.addColorStop(0, s.active);
        g.addColorStop(0.5 + 0.45 * Math.sin(t / 120), "#ffdf77");
        g.addColorStop(1, "#88aaff");
        ctx.fillStyle = g;
      }
      ctx.shadowColor = active && s.preset === "Neon" ? s.active : "#000c";
      ctx.shadowBlur = s.shadow * size;
      ctx.shadowOffsetY = s.offset * size;
      if (s.outline) {
        ctx.lineJoin = "round";
        ctx.lineWidth = size * s.outline;
        ctx.strokeStyle = s.stroke;
        ctx.strokeText(str, 0, 0);
      }
      ctx.fillText(str, 0, 0);
      ctx.restore();
      x += width + gap;
    }
  });
  ctx.restore();
}
