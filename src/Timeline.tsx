import { memo, useEffect, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
  Scissors,
  Trash2,
  Copy,
  Delete,
  Magnet,
  Minus,
  Plus,
  Combine,
  ListPlus,
} from "lucide-react";
import {
  type Clip,
  clamp,
  duration,
  effectLimit,
  end,
  track as newTrack,
  visibleTracks,
  local,
  move,
  patchClip,
  replace,
  seek,
  set,
  split,
  state,
  time,
  toggle,
  trim,
  useEditor,
} from "./model";
import { uid } from "./media";
import { Icon } from "./ui";
export function operation(action: string) {
  const { p, selected, t, edit } = state(),
    c = p.clips.find((v) => v.id === selected);
  if (!c || p.tracks[c.lane].locked) return;
  if (action === "Join split") {
    const next = p.clips.find(
      (n) =>
        n.lane === c.lane &&
        n.start === end(c) &&
        n.asset === c.asset &&
        n.speed === c.speed &&
        Math.abs(n.offset - c.offset - c.len * c.speed) < 1,
    );
    if (next) {
      const words = Array.from(new Map([...c.words, ...next.words].map((w) => [w.id, w])).values());
      edit({
        clips: p.clips
          .filter((v) => v !== next)
          .map((v) => (v === c ? { ...c, len: c.len + next.len, words } : v)),
      });
    }
    return;
  }
  if (action === "Split") {
    const parts = split(c, t);
    if (parts.length > 1) {
      edit(replace(p, c, parts));
      set({ selected: parts[1].id });
    }
  } else if (action === "Duplicate") {
    const next = { ...c, id: uid(), start: end(c) };
    edit({ ...replace(p, c, [c, next], true) });
    set({ selected: next.id });
  } else {
    edit(replace(p, c, [], action === "Ripple delete"));
    set({ selected: "" });
  }
}
export function shortcuts(e: KeyboardEvent) {
  if (
    (e.target as HTMLElement).closest("input,select,textarea,dialog,[contenteditable]") ||
    document.querySelector("dialog")
  )
    return;
  if (e.metaKey || e.ctrlKey) {
    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) state().redo();
      else state().undo();
    }
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    toggle();
  }
  if (e.code === "KeyS") operation("Split");
  if (e.key === "Delete" || e.key === "Backspace") operation("Delete");
  if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
    e.preventDefault();
    seek((Math.round((state().t * 30) / 1000 + (e.key === "ArrowRight" ? 1 : -1)) * 1000) / 30);
  }
}
const Strip = memo(function Strip({ c, px, snap }: { c: Clip; px: number; snap: boolean }) {
  const a = useEditor((s) => s.p.assets.find((a) => a.id === c.asset)),
    selected = useEditor((s) => s.selected === c.id);
  const kind = useEditor((s) => s.p.tracks[c.lane]?.kind);
  const fx = kind === "effects";
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !a?.peaks.length) return;
    const ctx = el.getContext("2d")!;
    el.width = Math.min(8000, Math.ceil(c.len * px));
    ctx.fillStyle = kind === "audio" || a.kind === "audio" ? "#52e0ca" : "#ffe2c2";
    for (let i = 0; i < el.width; i += 2) {
      const n = (c.offset + (c.len * c.speed * i) / el.width) / 20;
      const h = Math.min(18, 1 + 22 * (a.peaks[Math.floor(n)] || 0));
      ctx.fillRect(i, 10 - h / 2, 1.3, h);
    }
  }, [a, c, px, kind]);
  function drag(e: React.PointerEvent) {
    e.stopPropagation();
    const { p } = state(),
      mode = (e.target as HTMLElement).dataset.edge;
    set({ selected: c.id, playing: false });
    if (p.tracks[c.lane].locked) return;
    const rows = visibleTracks(p);
    const points = p.clips.filter((o) => o !== c).flatMap((o) => [o.start, end(o)]);
    const align = (t: number) => (snap ? (points.find((n) => Math.abs(t - n) * px < 6) ?? t) : t);
    const group = uid();
    function update(v: PointerEvent) {
      const d = Math.round((v.clientX - e.clientX) / px);
      const limit =
        a && a.kind !== "image" ? c.start + Math.round((a.duration - c.offset) / c.speed) : 1800000;
      const lane = rows[rows.indexOf(c.lane) + Math.round((v.clientY - e.clientY) / 46)];
      const allowed = !fx && lane !== undefined && p.tracks[lane].kind === kind;
      if (fx) {
        const max = effectLimit(p, c);
        const length = Math.min(34, c.len);
        if (mode === "left") {
          const start = clamp(align(c.start + d), 0, end(c) - length);
          patchClip(c.id, { start, len: end(c) - start }, group);
        } else if (mode === "right") {
          patchClip(c.id, { len: clamp(align(end(c) + d) - c.start, length, max - c.start) }, group);
        } else patchClip(c.id, { start: clamp(align(c.start + d), 0, Math.max(0, max - c.len)) }, group);
        return;
      }
      const left = align(c.start + d);
      const next =
        mode === "left"
          ? trim(c, clamp(left, Math.max(0, c.start - Math.round(c.offset / c.speed)), end(c) - 34), end(c))
          : mode === "right"
            ? trim(c, c.start, clamp(align(end(c) + d), c.start + 34, limit))
            : {
                ...move(c, left === c.start + d ? align(end(c) + d) - c.len : left),
                lane: allowed && !p.tracks[lane].locked ? lane : c.lane,
              };
      patchClip(c.id, next, group);
    }
    window.addEventListener("pointermove", update);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", update), {
      once: true,
    });
  }
  return (
    <button
      type="button"
      aria-label={"Select " + (a?.name || c.text || c.shape || c.effect)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          seek(c.start);
          set({ selected: c.id });
        }
      }}
      className={
        "strip " +
        (fx ? "fx" : kind === "audio" || a?.kind === "audio" ? "l4" : kind === "text" ? "l3" : "visual") +
        (selected ? " chosen" : "")
      }
      style={{
        left: c.start * px,
        width: Math.max(3, c.len * px),
        backgroundImage:
          kind !== "audio" && a?.thumb
            ? "linear-gradient(#1112,#1c100999),url(" + (a.strip || a.thumb) + ")"
            : undefined,
        backgroundSize: a?.strip
          ? "100% 100%, " + Math.max(72, (a.duration * px) / c.speed) + "px 100%"
          : undefined,
        backgroundPosition: a?.strip ? "0 0, " + (-c.offset * px) / c.speed + "px 0" : undefined,
      }}
      onPointerDown={drag}
    >
      <strong>{a?.name || c.text || c.shape || c.effect}</strong>
      <canvas height="20" ref={ref} />
      <i data-edge="left" title="Trim start" />
      <i data-edge="right" title="Trim end" />
    </button>
  );
});
// Playback only moves the playhead. Avoid rebuilding every caption and lane per frame.
function Playhead({ px, scroll }: { px: number; scroll: React.RefObject<HTMLElement | null> }) {
  const t = useEditor((s) => s.t);
  useEffect(() => {
    const el = scroll.current;
    if (el && state().playing && (t * px > el.scrollLeft + el.clientWidth - 140 || t * px < el.scrollLeft))
      el.scrollLeft = t * px - 50;
  }, [t, px, scroll]);
  return <div className="needle" style={{ left: 122, transform: `translateX(${t * px}px)` }} />;
}
export function Timeline({
  drop,
  effect,
  files,
}: {
  drop: (id: string, lane?: number, t?: number) => void;
  effect: (name: string, t: number, lane?: number) => void;
  files: (files: File[], lane?: number, t?: number) => void;
}) {
  const p = useEditor((s) => s.p),
    selected = useEditor((s) => s.selected),
    edit = state().edit;
  const rows = visibleTracks(p);
  const media = rows.filter((i) => p.tracks[i].kind === "media");
  const [manualZoom, zoom] = useState<number | "fit" | null>(null),
    [viewport, measure] = useState(0),
    [snap, magnet] = useState(true);
  const scroll = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = scroll.current!;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth) measure(el.clientWidth);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const total = duration(p);
  const space = Math.max(1, viewport - 122);
  const fit = viewport && total ? Math.max(1, space - 18) / total : 0.085;
  const px = manualZoom === "fit" ? Math.min(0.35, fit) : (manualZoom ?? Math.min(0.085, fit));
  const minZoom = Math.min(0.003, fit);
  const width = Math.max(space, Math.floor(total * px + 18)),
    step =
      [1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000, 600000].find((ms) => ms * px >= 54) ??
      Math.ceil(54 / px / 60000) * 60000;
  return (
    <section className="timeline">
      <div className="row bar">
        <button
          type="button"
          className="addLayer"
          title="Add layer"
          aria-label="Add layer"
          onClick={() => {
            edit({ tracks: [...p.tracks, newTrack("media", true)] });
            requestAnimationFrame(() => {
              if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
            });
          }}
        >
          <ListPlus size={16} />
          <span>Layer</span>
        </button>
        {(
          [
            ["Split", Scissors],
            ["Duplicate", Copy],
            ["Delete", Trash2],
            ["Ripple delete", Delete],
          ] as const
        ).map(([label, icon]) => (
          <Icon key={label} icon={icon} label={label} disabled={!selected} action={() => operation(label)} />
        ))}
        <Icon
          icon={Combine}
          label="Join split"
          disabled={
            !p.clips.some(
              (c) =>
                c.id === selected &&
                !p.tracks[c.lane].locked &&
                p.clips.some(
                  (n) =>
                    n.lane === c.lane &&
                    n.start === end(c) &&
                    n.asset === c.asset &&
                    n.speed === c.speed &&
                    Math.abs(n.offset - c.offset - c.len * c.speed) < 1,
                ),
            )
          }
          action={() => operation("Join split")}
        />
        <Icon icon={Magnet} label="Snap edges" action={() => magnet(!snap)} on={snap} />
        <span className="grow" />
        <small>30 fps</small>
        <button
          type="button"
          className="fitTracks"
          aria-label="Fit timeline"
          title="Fit timeline"
          onClick={() => {
            zoom("fit");
            if (scroll.current) scroll.current.scrollLeft = 0;
          }}
        >
          Fit
        </button>
        <Icon icon={Minus} label="Zoom timeline out" action={() => zoom(Math.max(minZoom, px / 1.5))} />
        <input
          aria-label="Timeline zoom"
          type="range"
          min={minZoom}
          max=".35"
          step="any"
          value={px}
          onChange={(e) => zoom(+e.target.value)}
        />
        <Icon icon={Plus} label="Zoom timeline in" action={() => zoom(Math.min(0.35, px * 1.5))} />
      </div>
      <section
        aria-label="Timeline layers"
        className="scroll"
        ref={scroll}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const rail = (e.target as HTMLElement).closest<HTMLElement>("[data-lane]");
          const lane = rail ? Number(rail.dataset.lane) : undefined;
          const x =
            e.clientX - e.currentTarget.getBoundingClientRect().left + e.currentTarget.scrollLeft - 122;
          const at = Math.max(0, Math.round(x / px));
          const asset = e.dataTransfer.getData("application/x-cutflint-asset");
          const name = e.dataTransfer.getData("application/x-cutflint-effect");
          if (asset) drop(asset, lane, at);
          else if (name) effect(name, at, lane);
          else if (e.dataTransfer.files.length) files(Array.from(e.dataTransfer.files), lane, at);
        }}
        onPointerDownCapture={(e) => {
          // Keep time under the pointer stable when trimming changes the project duration.
          if ((e.target as HTMLElement).closest(".strip")) zoom(px);
        }}
      >
        <div style={{ width: width + 122, minWidth: "100%", position: "relative" }}>
          <div
            className="ruler"
            onPointerDown={(e) => {
              const left = e.currentTarget.getBoundingClientRect().left;
              const scrub = (x: number) => seek(Math.round(((x - left) / px) * 0.03) / 0.03);
              scrub(e.clientX);
              const fn = (v: PointerEvent) => scrub(v.clientX);
              window.addEventListener("pointermove", fn);
              window.addEventListener("pointerup", () => window.removeEventListener("pointermove", fn), {
                once: true,
              });
            }}
          >
            {Array.from({ length: Math.ceil(width / px / step) }, (_, i) => (
              <span key={time(i * step)} style={{ left: i * px * step }}>
                {time(i * step).slice(0, 5)}
              </span>
            ))}
          </div>
          {!rows.length && <div className="emptyTimeline">Drop media here or add a layer</div>}
          {rows.map((i) => {
            const track = p.tracks[i];
            const label =
              track.kind === "media"
                ? "Layer " + (media.indexOf(i) + 1)
                : track.kind === "effects"
                  ? "Effects"
                  : track.kind === "captions"
                    ? "Captions"
                    : track.kind === "audio"
                      ? "Audio"
                      : track.kind === "text"
                        ? "Text"
                        : "Overlay";
            const empty = track.manual && !p.clips.some((c) => c.lane === i);
            const change = (k: "hidden" | "locked" | "muted" | "manual") =>
              edit({ tracks: p.tracks.map((tr, j) => (i === j ? { ...tr, [k]: !tr[k] } : tr)) });
            return (
              <div className="lane" key={i}>
                <div className="laneName">
                  {label}
                  <Icon
                    icon={track.locked ? Lock : Unlock}
                    label={"Lock " + label}
                    on={track.locked}
                    action={() => change("locked")}
                  />
                  {track.kind !== "audio" ? (
                    <Icon
                      icon={track.hidden ? EyeOff : Eye}
                      label={"Visibility " + label}
                      on={track.hidden}
                      action={() => change("hidden")}
                    />
                  ) : null}
                  {(track.kind === "media" || track.kind === "audio" || track.kind === "overlay") && (
                    <Icon
                      icon={track.muted ? VolumeX : Volume2}
                      label={"Mute " + label}
                      on={track.muted}
                      action={() => change("muted")}
                    />
                  )}
                </div>
                <fieldset
                  aria-label={label + " track"}
                  className="rail"
                  data-lane={i}
                  onPointerDown={(e) => seek((e.clientX - e.currentTarget.getBoundingClientRect().left) / px)}
                >
                  {empty && !track.locked && (
                    <button
                      type="button"
                      className="removeLayer"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => change("manual")}
                    >
                      Remove empty layer
                    </button>
                  )}
                  {track.kind === "captions"
                    ? p.clips.flatMap((c) =>
                        c.words.map((w) => {
                          const a = Math.max(c.start, local(c, w.start)),
                            b = Math.min(end(c), local(c, w.end));
                          return b > a ? (
                            <button
                              type="button"
                              key={c.id + w.id}
                              className="cue"
                              style={{ left: a * px, width: (b - a) * px }}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => {
                                seek(a);
                                set({ selected: c.id });
                              }}
                            >
                              {w.text}
                            </button>
                          ) : null;
                        }),
                      )
                    : p.clips
                        .filter((c) => c.lane === i)
                        .map((c) => <Strip key={c.id} c={c} px={px} snap={snap} />)}
                </fieldset>
              </div>
            );
          })}
          <Playhead px={px} scroll={scroll} />
        </div>
      </section>
    </section>
  );
}
