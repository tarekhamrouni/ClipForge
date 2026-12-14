import { type Project, type Clip, source, end, clamp, visual, paintOrder, captionTrack } from "./model";
import { drawWords } from "./captions";
import { resources, players, wait } from "./media";
import { fade } from "./audio";
export const transitions = [
  "None",
  "Crossfade",
  "Fade to black",
  "Fade to white",
  "Slide left",
  "Slide right",
  "Zoom",
  "Wipe",
];
export const filters = ["None", "Monochrome", "Vintage", "Cool", "Punch"];
export const effects = ["None", "Blur", "Pulse", "Shake"];
export function size(p: Project, short: number) {
  const k = short / Math.min(p.w, p.h);
  return [2 * Math.round((p.w * k) / 2), 2 * Math.round((p.h * k) / 2)];
}
type C = CanvasRenderingContext2D;
function layer(
  ctx: C,
  p: Project,
  c: Clip,
  t: number,
  node: HTMLImageElement | HTMLVideoElement | undefined,
  timed: string[],
) {
  const { width: w, height: h } = ctx.canvas;
  const has = (name: string) => c.effect === name || timed.includes(name);
  ctx.save();
  const f = clamp((t - c.start) / c.transitionMs, 0, 1);
  ctx.globalAlpha = (c.opacity / 100) * fade(c, t);
  if (f < 1)
    switch (c.transition) {
      case "Fade to black":
      case "Fade to white":
        ctx.fillStyle = c.transition.slice(8);
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha *= f;
        break;
      case "Crossfade":
        ctx.globalAlpha *= f;
        break;
      case "Slide left":
      case "Slide right":
        ctx.translate((1 - f) * w * (c.transition === "Slide left" ? 1 : -1), 0);
        break;
      case "Wipe":
        ctx.beginPath();
        ctx.rect(0, 0, w * f, h);
        ctx.clip();
        break;
      case "Zoom":
        ctx.translate((w * (1 - f)) / 2, (h * (1 - f)) / 2);
        ctx.scale(f, f);
        break;
    }
  ctx.translate((c.x * w) / 100, (c.y * h) / 100);
  ctx.rotate((c.rotate * Math.PI) / 180);
  const k = (c.scale / 100) * (has("Pulse") ? 1 + 0.05 * Math.sin(t / 120) : 1);
  ctx.scale(k * (c.flipX ? -1 : 1), k * (c.flipY ? -1 : 1));
  if (has("Shake")) ctx.translate(w * 0.01 * Math.sin(t / 30), h * 0.008 * Math.cos(t / 42));
  if (node) {
    const a = p.assets.find((a) => a.id === c.asset)!;
    const sx = (a.w * c.cropX) / 200,
      sy = (a.h * c.cropY) / 200,
      sw = a.w - 2 * sx,
      sh = a.h - 2 * sy;
    const ratio = (c.fit === "Fit" ? Math.min : Math.max)(w / sw, h / sh);
    const paint = (r: number) =>
      ctx.drawImage(node, sx, sy, sw, sh, (-sw * r) / 2, (-sh * r) / 2, sw * r, sh * r);
    if (p.blur && c.lane === p.tracks.findIndex((t) => t.kind === "media") && c.fit === "Fit") {
      ctx.filter = "blur(" + w * 0.035 + "px)";
      paint(Math.max(w / sw, h / sh) * 1.2);
    }
    const fx = ["", "grayscale(1)", "sepia(.55)", "hue-rotate(25deg)", "contrast(1.3) saturate(1.4)"][
      filters.indexOf(c.filter)
    ];
    ctx.filter =
      "brightness(" +
      c.brightness * 2 ** c.exposure +
      "%) contrast(" +
      c.contrast +
      "%) saturate(" +
      c.saturation +
      "%) sepia(" +
      Math.abs(c.temp) * 0.5 +
      "%) hue-rotate(" +
      ((c.temp < 0 ? 170 : 0) + c.tint) +
      "deg) " +
      fx +
      (has("Blur") ? " blur(" + w * 0.01 + "px)" : "");
    paint(ratio);
  } else if (c.shape) {
    ctx.fillStyle = c.style.color;
    ctx.beginPath();
    if (c.shape === "Circle") ctx.arc(0, 0, w * 0.2, 0, Math.PI * 2);
    else ctx.rect(-w * 0.24, -h * 0.1, w * 0.48, h * 0.2);
    ctx.fill();
  } else if (c.text) {
    ctx.translate(-w / 2, -h / 2);
    drawWords(ctx, [{ id: "", text: c.text, start: c.start, end: end(c), segment: "" }], t, c.style, true);
  }
  ctx.restore();
}
// The first seek on a freshly split clip must wait for metadata before assigning source time.
async function seekFrame(v: HTMLVideoElement, dest: number) {
  if (v.readyState === 0) await wait(v, "loadedmetadata");
  if (Math.abs(v.currentTime - dest) > 0.00001) v.currentTime = dest;
  if (v.seeking) await wait(v, "seeked");
  if (v.readyState < 2) await wait(v, "loadeddata");
}
export async function render(
  canvas: HTMLCanvasElement,
  p: Project,
  t: number,
  playing = false,
  exact = false,
) {
  const ctx = canvas.getContext("2d")!;
  const active = p.clips.filter((c) => t >= c.start && t < end(c));
  const layers = active.filter((c) => visual(p, c)).sort((a, b) => paintOrder(p, a, b));
  for (const [id, v] of players) {
    const showing = layers.some((c) => c.id === id);
    if (!playing || !showing) v.pause();
    if (!showing && players.size > 8) {
      v.removeAttribute("src");
      v.load();
      players.delete(id);
    }
  }
  const pending: Promise<void>[] = [];
  const effectsAtTime = active.filter((c) => p.tracks[c.lane].kind === "effects" && !p.tracks[c.lane].hidden);
  const frames = layers.map((c) => {
    let node = resources.get(c.asset)?.node;
    if (node instanceof HTMLVideoElement) {
      let v = players.get(c.id);
      if (!v) {
        v = node.cloneNode() as HTMLVideoElement;
        v.muted = true;
        v.playsInline = true;
        v.preload = "auto";
        players.set(c.id, v);
      }
      const dest = source(c, t) / 1000;
      if (exact) pending.push(seekFrame(v, dest));
      else if (Math.abs(v.currentTime - dest) > (playing ? 0.095 : 0.00001) || v.readyState === 0)
        v.currentTime = dest;
      if (playing) {
        v.playbackRate = c.speed;
        if (v.paused) void v.play().catch(() => {});
      }
      node = v;
    }
    return {
      node,
      c,
      timed: effectsAtTime.filter((f) => p.tracks[f.lane].target === c.lane).map((f) => f.effect),
    };
  });
  if (pending.length) await Promise.all(pending);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const { node, c, timed } of frames)
    if (!(node instanceof HTMLVideoElement) || node.readyState >= 2) layer(ctx, p, c, t, node, timed);
  if (!captionTrack(p)?.hidden)
    for (const c of active) if (c.words.length) drawWords(ctx, c.words, source(c, t), p.style);
}
