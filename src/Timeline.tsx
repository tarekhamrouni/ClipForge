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
  Keyboard,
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
  seek,
  set,
  state,
  time,
  toggle,
  trim,
  useEditor,
} from "./model";
import { selectClip, editSelection } from "./selection";
import { uid } from "./media";
import { Icon, Modal } from "./ui";
export function operation(action: string) {
  const { p, selection, t, edit } = state();
  if (action === "Join split") {
    const c = p.clips.find((v) => v.id === selection[0]);
    if (selection.length !== 1 || !c || p.tracks[c.lane].locked) return;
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
  const result = editSelection(p, selection, action, t);
  if (!result) return;
  edit({ clips: result.clips });
  const available = new Set(state().p.clips.map((v) => v.id));
  set({ selection: result.selection.filter((id) => available.has(id)), playing: false });
}
export function shortcuts(e: KeyboardEvent) {
  if (
    (e.target as HTMLElement).closest("input,select,textarea,dialog,[contenteditable]") ||
    document.querySelector("dialog")
  )
    return;
  if (e.metaKey || e.ctrlKey) {
    const key = e.key.toLowerCase();
    if (e.altKey || (e.shiftKey && key !== "z")) return;
    if (key === "a") {
      const { p } = state();
      e.preventDefault();
      set({ selection: p.clips.filter((c) => !p.tracks[c.lane].locked).map((c) => c.id), playing: false });
    } else if (key === "d" && state().selection.length) {
      e.preventDefault();
      if (!e.repeat) operation("Duplicate");
    } else if (key === "y" || key === "z") {
      e.preventDefault();
      if (e.shiftKey || key === "y") state().redo();
      else state().undo();
    }
    return;
  }
  if (e.altKey) return;
  if (e.key === "Escape") set({ selection: [] });
  if (e.code === "Space") {
    e.preventDefault();
    toggle();
  }
  if (e.code === "KeyS") operation("Split");
  if (e.key === "Delete" || e.key === "Backspace") {
    e.preventDefault();
    if (!e.repeat) operation(e.shiftKey ? "Ripple delete" : "Delete");
  }
  if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
    e.preventDefault();
    seek((Math.round((state().t * 30) / 1000 + (e.key === "ArrowRight" ? 1 : -1)) * 1000) / 30);
  }
}
const Strip = memo(function Strip({ c, px, snap, selected }: { c: Clip; px: number; snap: boolean; selected: boolean }) {
  const a = useEditor((s) => s.p.assets.find((a) => a.id === c.asset));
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
    if (e.button !== 0) return;
    const { p, selection } = state();
    if (p.tracks[c.lane].locked) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      set({ selection: selectClip(p, selection, c, e), playing: false });
      return;
    }
    const mode = (e.target as HTMLElement).dataset.edge;
    const multiple = !mode && selected && selection.length > 1;
    const ids = new Set(multiple ? selection : [c.id]);
    set({ selection: [...ids], playing: false });
    const moving = p.clips.filter((v) => ids.has(v.id));
    const earliest = Math.min(...moving.map((v) => v.start));
    const rows = visibleTracks(p);
    const points = p.clips.filter((o) => !ids.has(o.id)).flatMap((o) => [o.start, end(o)]);
    const align = (t: number) => (snap ? (points.find((n) => Math.abs(t - n) * px < 6) ?? t) : t);
    const group = "drag:" + uid();
    let dragged = false;
    function update(v: PointerEvent) {
      if (!dragged && Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 3) return;
      dragged = true;
      const d = Math.round((v.clientX - e.clientX) / px);
      if (multiple) {
        const left = align(c.start + d);
        const delta = Math.max(-earliest, left === c.start + d ? align(end(c) + d) - end(c) : left - c.start);
        const clips = p.clips.map((o) => ids.has(o.id) ? move(o, o.start + delta) : o);
        // Keep selected effect strips within their target media when moving the group.
        if (clips.some((o) => ids.has(o.id) && p.tracks[o.lane].kind === "effects" &&
          end(o) > effectLimit({ ...p, clips }, o))) return;
        state().edit({ clips }, group);
        return;
      }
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
    function finish(v: PointerEvent) {
      window.removeEventListener("pointermove", update);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (v.type === "pointerup" && multiple && !dragged) set({ selection: [c.id] });
    }
    window.addEventListener("pointermove", update);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }
  return (
    <button
      type="button"
      aria-pressed={selected}
      title="Ctrl or Cmd + click to toggle · Shift + click for a range"
      aria-label={"Select " + (a?.name || c.text || c.shape || c.effect)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          seek(c.start);
          set({ selection: selectClip(state().p, state().selection, c, e) });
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
    selection = useEditor((s) => s.selection),
    edit = state().edit;
  const selected = new Set(selection);
  const rows = visibleTracks(p);
  const media = rows.filter((i) => p.tracks[i].kind === "media");
  const [help, showHelp] = useState(false);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (e.key === "?" && !(e.target as HTMLElement).closest("input,textarea,select,[contenteditable]") &&
        !document.querySelector("dialog")) showHelp(true);
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);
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
          <Icon key={label} icon={icon} label={label} disabled={!selection.length} action={() => operation(label)} />
        ))}
        <Icon
          icon={Combine}
          label="Join split"
          disabled={
            !p.clips.some(
              (c) =>
                selection.length === 1 && c.id === selection[0] &&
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
        <button type="button" className="icon shortcutHelp" aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)" onClick={() => showHelp(true)}><Keyboard size={16} /></button>
        {help && (
          <Modal title="Keyboard shortcuts" close={() => showHelp(false)}>
            <p>Use Cmd instead of Ctrl on Mac. Drag a selected clip to move the group. The inspector edits the last clip selected.</p>
            <dl className="shortcutKeys">
              {[
                ["Ctrl + click", "Add or remove a clip"],
                ["Shift + click", "Select a range on one layer"],
                ["Ctrl + A", "Select all unlocked clips"],
                ["Esc", "Clear selection"],
                ["Ctrl + D", "Duplicate selection"],
                ["S", "Split at playhead"],
                ["Delete", "Delete selection"],
                ["Shift + Delete", "Ripple delete"],
                ["Ctrl + Z", "Undo"],
                ["Ctrl + Shift + Z", "Redo"],
                ["Ctrl + S", "Save project"],
                ["Space", "Play or pause"],
                ["← / →", "Step one frame"],
              ].map(([keys, label]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{label}</dd></div>)}
            </dl>
          </Modal>
        )}
        <span className="grow" />
        <small aria-live="polite">{selection.length > 1 ? selection.length + " selected" : "30 fps"}</small>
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
                  onPointerDown={(e) => {
                    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) set({ selection: [] });
                    seek((e.clientX - e.currentTarget.getBoundingClientRect().left) / px);
                  }}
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
                                set({ selection: [c.id] });
                              }}
                            >
                              {w.text}
                            </button>
                          ) : null;
                        }),
                      )
                    : p.clips
                        .filter((c) => c.lane === i)
                        .map((c) => <Strip key={c.id} selected={selected.has(c.id)} c={c} px={px} snap={snap} />)}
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
