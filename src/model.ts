import { create } from "zustand";
import { type Asset, uid } from "./media";
export const kinds = ["media", "overlay", "text", "audio", "captions", "effects"] as const;
export type Kind = (typeof kinds)[number];
export function track(kind: Kind = "media", manual = false, target = -1) {
  return { kind, manual, target, hidden: false, locked: false, muted: false };
}
export type Track = ReturnType<typeof track>;
export type Word = {
  id: string;
  text: string;
  start: number;
  end: number;
  segment: string;
  confidence?: number;
};
export const style = {
  preset: "Viral Pop",
  mode: "Highlight",
  font: "Anton",
  size: 10,
  weight: 400,
  color: "#ffffff",
  active: "#ffdf27",
  past: "#babaca",
  bg: "#000000",
  alpha: 0,
  radius: 12,
  stroke: "#101019",
  outline: 0.04,
  shadow: 0.15,
  offset: 0.06,
  upper: true,
  spacing: 0,
  line: 1.2,
  align: "center",
  x: 50,
  y: 72,
  width: 90,
  enter: "Fade",
  exit: "Fade",
  motion: "Pop",
  intensity: 25,
  ms: 140,
  max: 4,
  lines: 2,
};
export type Style = typeof style;
export function clip(asset = "", lane = 0, start = 0, len = 3000) {
  return {
    id: uid(),
    asset,
    lane,
    start,
    len,
    offset: 0,
    speed: 1,
    x: 50,
    y: 50,
    scale: 100,
    rotate: 0,
    opacity: 100,
    flipX: false,
    flipY: false,
    fit: "Fill",
    cropX: 0,
    cropY: 0,
    volume: 100,
    mute: false,
    duck: false,
    fadeIn: 0,
    fadeOut: 0,
    transition: "None",
    transitionMs: 500,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    exposure: 0,
    temp: 0,
    tint: 0,
    filter: "None",
    effect: "None",
    text: "",
    shape: "",
    style: { ...style, y: 50, enter: "None", exit: "None", upper: false },
    words: [] as Word[],
  };
}
export type Clip = ReturnType<typeof clip>;
export function project(name = "Untitled project") {
  return {
    id: uid(),
    name,
    ratio: "9:16",
    w: 1080,
    h: 1920,
    bg: "#000000",
    blur: false,
    assets: [] as Asset[],
    clips: [] as Clip[],
    tracks: [] as Track[],
    style: { ...style },
    modified: Date.now(),
  };
}
export type Project = ReturnType<typeof project>;
export const end = (c: Clip) => c.start + c.len;
export const duration = (p: Project) =>
  p.clips.reduce((v, c) => (p.tracks[c.lane]?.kind === "effects" ? v : Math.max(v, end(c))), 0);
export const captionTrack = (p: Project) => p.tracks.find((t) => t.kind === "captions");
export function effectLimit(p: Project, fx: Clip) {
  const target = p.tracks[fx.lane].target;
  return p.clips.reduce((max, c) => (c.lane === target && c.asset ? Math.max(max, end(c)) : max), 0);
}
export function paintOrder(p: Project, a: Clip, b: Clip) {
  const rank = (c: Clip) => {
    const kind = p.tracks[c.lane].kind;
    return kind === "text" ? 2 : kind === "overlay" ? 1 : 0;
  };
  return rank(a) - rank(b) || a.lane - b.lane || a.start - b.start;
}
export function visual(p: Project, c: Clip) {
  const kind = p.tracks[c.lane]?.kind;
  return (
    kind !== "audio" &&
    kind !== "effects" &&
    !p.tracks[c.lane]?.hidden &&
    (!c.asset || p.assets.find((a) => a.id === c.asset)?.kind !== "audio")
  );
}
export function visibleTracks(p: Project) {
  const used = new Set(p.clips.map((c) => c.lane));
  const captions = p.clips.some((c) => c.words.length);
  return p.tracks
    .map((_, i) => i)
    .filter((i) => (p.tracks[i].kind === "captions" ? captions : used.has(i) || p.tracks[i].manual));
}
// Older projects used fixed slots. Keep clip indices and their mute/lock settings intact.
export const legacyKinds: Kind[] = ["media", "media", "overlay", "text", "audio", "audio", "captions"];
function syncTracks(p: Project) {
  if (p.tracks.some((t) => !t.kind)) p.tracks = p.tracks.map((t, i) => ({ ...track(legacyKinds[i]), ...t }));
  if (!captionTrack(p) && p.clips.some((c) => c.words.length)) p.tracks = [...p.tracks, track("captions")];
  if (p.tracks.some((t) => t.kind === "effects")) {
    const ends = new Map<number, number>();
    for (const c of p.clips)
      if (c.asset && p.tracks[c.lane].kind !== "effects")
        ends.set(c.lane, Math.max(ends.get(c.lane) ?? 0, end(c)));
    p.clips = p.clips.flatMap((c) => {
      const tr = p.tracks[c.lane];
      if (tr.kind !== "effects") return [c];
      const limit = ends.get(tr.target) ?? 0;
      return limit <= c.start ? [] : [end(c) > limit ? { ...c, len: limit - c.start } : c];
    });
  }
  return p;
}
export function slot(p: Project, kind: Kind, start?: number, len = 0, target = -1) {
  const lane = p.tracks.findIndex(
    (t, i) =>
      t.kind === kind &&
      !t.locked &&
      !t.hidden &&
      t.target === target &&
      (start === undefined || !p.clips.some((c) => c.lane === i && start < end(c) && start + len > c.start)),
  );
  return lane >= 0
    ? { lane, tracks: p.tracks }
    : { lane: p.tracks.length, tracks: [...p.tracks, track(kind, false, target)] };
}
export const source = (c: Clip, t: number) => c.offset + (t - c.start) * c.speed;
export const local = (c: Clip, t: number) => Math.round(c.start + (t - c.offset) / c.speed);
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const move = (c: Clip, start: number) => ({ ...c, start: Math.max(0, Math.round(start)) });
export function trim(c: Clip, a: number, b: number) {
  return { ...c, start: a, len: b - a, offset: Math.round(source(c, a)) };
}
export function split(c: Clip, t: number) {
  if (t <= c.start || t >= end(c)) return [c];
  return [trim(c, c.start, t), { ...trim(c, t, end(c)), id: uid(), transition: "None" }];
}
export function cut(c: Clip, cuts: number[][]) {
  let at = c.start,
    pos = at;
  const pieces: Clip[] = [];
  for (const [a, b] of [...cuts, [end(c), end(c)]]) {
    if (a > at) {
      pieces.push({ ...trim(c, at, a), id: uid(), start: pos });
      pos += a - at;
    }
    at = b;
  }
  return pieces;
}
export function replace(p: Project, c: Clip, parts: Clip[], ripple = false) {
  const delta = parts.reduce((s, v) => s + v.len, 0) - c.len;
  return {
    ...p,
    clips: p.clips.flatMap((v) =>
      v.id === c.id
        ? parts
        : ripple && v.lane === c.lane && v.start >= end(c)
          ? [move(v, v.start + delta)]
          : [v],
    ),
  };
}
export const time = (t: number) =>
  [Math.floor(t / 60000), Math.floor(t / 1000) % 60].map((n) => String(n).padStart(2, "0")).join(":") +
  "." +
  String(Math.floor(t % 1000)).padStart(3, "0");
type Store = {
  p: Project;
  past: Project[];
  future: Project[];
  // Selection order is transient. The last clip drives the inspector.
  selection: string[];
  t: number;
  playing: boolean;
  open: (p: Project) => void;
  edit: (patch: Partial<Project>, group?: string) => void;
  undo: () => void;
  redo: () => void;
};
function retained(p: Project, ids: string[]) {
  if (!ids.length) return ids;
  const available = new Set(p.clips.filter((c) => !p.tracks[c.lane].locked).map((c) => c.id));
  return ids.every((id) => available.has(id)) ? ids : ids.filter((id) => available.has(id));
}
let key = "",
  last = 0;
export const useEditor = create<Store>((set) => ({
  p: project(),
  past: [],
  future: [],
  selection: [],
  t: 0,
  playing: false,
  open: (p) => {
    key = "";
    set({
      p: syncTracks({ ...p }),
      past: [],
      future: [],
      selection: retained(p, p.clips.slice(0, 1).map((clip) => clip.id)),
      t: 0,
      playing: false,
    });
  },
  edit: (patch, group = "") =>
    set((s) => {
      const now = Date.now(),
        join = group && group === key && (group.startsWith("drag:") || now - last < 400);
      key = group;
      last = now;
      const p = syncTracks({ ...s.p, ...patch, modified: now });
      return {
        p,
        selection: retained(p, s.selection),
        past: join ? s.past : [...s.past.slice(-59), s.p],
        future: [],
        t: Math.min(duration(p), s.t),
      };
    }),
  undo: () =>
    set((s) => {
      key = "";
      const p = s.past.at(-1);
      return p
        ? {
            p,
            selection: retained(p, s.selection),
            past: s.past.slice(0, -1),
            future: [s.p, ...s.future],
            playing: false,
            t: Math.min(duration(p), s.t),
          }
        : {};
    }),
  redo: () =>
    set((s) => {
      key = "";
      const p = s.future[0];
      return p
        ? {
            p,
            selection: retained(p, s.selection),
            past: [...s.past, s.p],
            future: s.future.slice(1),
            playing: false,
            t: Math.min(duration(p), s.t),
          }
        : {};
    }),
}));
export const state = useEditor.getState,
  set = useEditor.setState;
export function patchClip(id: string, patch: Partial<Clip>, group = "") {
  const { p, edit } = state();
  edit(
    { clips: p.clips.map((c) => (c.id === id && !p.tracks[c.lane].locked ? { ...c, ...patch } : c)) },
    group,
  );
}
export function seek(t: number) {
  set({ t: clamp(Math.round(t), 0, duration(state().p)), playing: false });
}
export function toggle() {
  const { p, t, playing } = state();
  if (duration(p)) set({ playing: !playing, t: t >= duration(p) ? 0 : t });
}
