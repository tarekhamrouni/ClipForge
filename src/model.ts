import { create } from "zustand";
import { type Asset, uid } from "./media";
export const lanes = ["V1", "V2", "Overlay", "Text", "A1", "A2", "Captions"];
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
    tracks: lanes.map(() => ({ hidden: false, locked: false, muted: false })),
    style: { ...style },
    modified: Date.now(),
  };
}
export type Project = ReturnType<typeof project>;
export const end = (c: Clip) => c.start + c.len;
export const duration = (p: Project) => p.clips.reduce((v, c) => Math.max(v, end(c)), 0);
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
  selected: string;
  t: number;
  playing: boolean;
  open: (p: Project) => void;
  edit: (patch: Partial<Project>, group?: string) => void;
  undo: () => void;
  redo: () => void;
};
let key = "",
  last = 0;
export const useEditor = create<Store>((set) => ({
  p: project(),
  past: [],
  future: [],
  selected: "",
  t: 0,
  playing: false,
  open: (p) => {
    key = "";
    set({ p, past: [], future: [], selected: p.clips[0]?.id || "", t: 0, playing: false });
  },
  edit: (patch, group = "") =>
    set((s) => {
      const now = Date.now(),
        join = group && group === key && now - last < 400;
      key = group;
      last = now;
      const p = { ...s.p, ...patch, modified: now };
      return {
        p,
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
