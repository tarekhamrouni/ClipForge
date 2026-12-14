import { type Clip, type Project, end, move, split } from "./model";
import { uid } from "./media";

type Modifiers = { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };
export function selectClip(p: Project, ids: string[], clip: Clip, keys: Modifiers) {
  const toggle = keys.ctrlKey || keys.metaKey;
  if (p.tracks[clip.lane].locked) return ids;
  if (keys.shiftKey) {
    const anchor = p.clips.find((v) => v.id === ids.at(-1));
    if (anchor && anchor.lane === clip.lane) {
      const start = Math.min(anchor.start, clip.start);
      const last = Math.max(anchor.start, clip.start);
      const range = p.clips.filter((v) =>
        v.lane === clip.lane && v.start >= start && v.start <= last && v !== clip);
      return [...new Set([...(toggle ? ids.filter((id) => id !== clip.id) : []),
        ...range.map((v) => v.id), clip.id])];
    }
  }
  if (!toggle) return [clip.id];
  return ids.includes(clip.id) ? ids.filter((id) => id !== clip.id) : [...ids, clip.id];
}

export function editSelection(p: Project, ids: string[], action: string, time: number) {
  const selected = new Set(ids);
  const clips = p.clips.filter((c) => selected.has(c.id) && !p.tracks[c.lane].locked);
  if (!clips.length) return;
  const chosen = new Set(clips);
  const rest = p.clips.filter((c) => !chosen.has(c));
  if (action === "Delete") return { clips: rest, selection: [] };
  if (action === "Split") {
    const right = new Map<string, string>();
    const parts = p.clips.flatMap((c) => {
      if (!chosen.has(c)) return [c];
      const pieces = split(c, time);
      if (pieces.length > 1) right.set(c.id, pieces[1].id);
      return pieces;
    });
    if (right.size) return { clips: parts, selection: ids.map((id) => right.get(id) ?? id) };
  }
  if (action === "Duplicate") {
    const last = Math.max(...clips.map(end));
    const span = last - Math.min(...clips.map((c) => c.start));
    const lanes = new Set(clips.map((c) => c.lane));
    const copies = clips.map((c) => ({ ...c, id: uid(), start: c.start + span }));
    const shifted = p.clips.map((c) =>
      lanes.has(c.lane) && c.start >= last ? move(c, c.start + span) : c);
    return { clips: [...shifted, ...copies], selection: copies.map((c) => c.id) };
  }
  if (action === "Ripple delete") {
    // Merge overlapping cuts on each layer so shared time is removed only once.
    const cuts = new Map<number, { start: number; end: number }[]>();
    for (const c of clips.sort((a, b) => a.start - b.start)) {
      const ranges = cuts.get(c.lane) ?? [];
      const last = ranges.at(-1);
      if (last && last.end >= c.start) last.end = Math.max(last.end, end(c));
      else ranges.push({ start: c.start, end: end(c) });
      cuts.set(c.lane, ranges);
    }
    return {
      clips: rest.map((c) => {
        let delta = 0;
        for (const range of cuts.get(c.lane) ?? []) {
          if (range.end > c.start) break;
          delta += range.end - range.start;
        }
        return delta ? move(c, c.start - delta) : c;
      }),
      selection: [],
    };
  }
}
