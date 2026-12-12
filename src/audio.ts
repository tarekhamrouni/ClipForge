import { type Clip, type Project, source, end, clamp } from "./model";
import { resources } from "./media";
export function silence(c: Clip, peaks: number[], db: number, min: number, pad: number) {
  const cuts: number[][] = [];
  let start = -1;
  for (let t = c.start; t <= end(c) + 20; t += 20) {
    if (t < end(c) && (peaks[Math.floor(source(c, t) / 20)] ?? 0) < 10 ** (db / 20)) {
      if (start < 0) start = t;
    } else if (start >= 0) {
      const stop = Math.min(t, end(c));
      if (stop - start >= min && stop - start > pad * 2) cuts.push([start + pad, stop - pad]);
      start = -1;
    }
  }
  return cuts;
}
export function fade(c: Clip, t: number) {
  return clamp(
    Math.min(c.fadeIn ? (t - c.start) / c.fadeIn : 1, c.fadeOut ? (end(c) - t) / c.fadeOut : 1),
    0,
    1,
  );
}
export function schedule(ctx: BaseAudioContext, p: Project, t: number, zero: number) {
  const nodes: AudioBufferSourceNode[] = [];
  const audible = p.clips.filter((c) => !c.mute && !p.tracks[c.lane].muted && resources.get(c.asset)?.pcm);
  const voices = audible
    .filter((c) => !c.duck)
    .map((c) => ({ c, peaks: p.assets.find((a) => a.id === c.asset)!.peaks }));
  for (const c of audible) {
    const from = Math.max(t, c.start);
    if (ctx instanceof OfflineAudioContext && from >= t + (ctx.length / ctx.sampleRate) * 1000) continue;
    if (from >= end(c)) continue;
    const src = ctx.createBufferSource(),
      gain = ctx.createGain(),
      at = (n: number) => zero + (n - t) / 1000;
    src.buffer = resources.get(c.asset)!.pcm!;
    src.playbackRate.value = c.speed;
    src.connect(gain);
    gain.connect(ctx.destination);
    const level = (n: number) =>
      ((fade(c, n) * c.volume) / 100) *
      (c.duck &&
      voices.some(
        ({ c: v, peaks }) =>
          n >= v.start && n < end(v) && (peaks[Math.floor(source(v, n) / 20)] || 0) > 0.035,
      )
        ? 0.25
        : 1);
    gain.gain.setValueAtTime(level(from), at(from));
    if (c.duck) {
      for (
        let i = from + 40;
        i <
        Math.min(
          end(c),
          ctx instanceof OfflineAudioContext ? t + (ctx.length / ctx.sampleRate) * 1000 + 40 : Infinity,
        );
        i += 40
      )
        gain.gain.linearRampToValueAtTime(level(i), at(i));
    } else
      for (const n of [
        c.start + c.fadeIn,
        end(c) - c.fadeOut,
        (c.start * c.fadeOut + end(c) * c.fadeIn) / (c.fadeIn + c.fadeOut),
      ].sort((a, b) => a - b))
        if (n > from && n < end(c)) gain.gain.linearRampToValueAtTime(level(n), at(n));
    gain.gain.linearRampToValueAtTime(level(end(c)), at(end(c)));
    src.start(at(from), source(c, from) / 1000);
    src.stop(at(end(c)));
    nodes.push(src);
  }
  return () => {
    for (const n of nodes) n.stop();
  };
}
