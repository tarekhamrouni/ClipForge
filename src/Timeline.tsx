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
} from "lucide-react";
import {
  type Clip,
  clamp,
  duration,
  end,
  lanes,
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
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !a?.peaks.length) return;
    const ctx = el.getContext("2d")!;
    el.width = Math.min(8000, Math.ceil(c.len * px));
    ctx.fillStyle = c.lane >= 4 ? "#52e0ca" : "#ffe2c2";
    for (let i = 0; i < el.width; i += 2) {
      const n = (c.offset + (c.len * c.speed * i) / el.width) / 20;
      const h = Math.min(18, 1 + 22 * (a.peaks[Math.floor(n)] || 0));
      ctx.fillRect(i, 10 - h / 2, 1.3, h);
    }
  }, [a, c, px]);
  function drag(e: React.PointerEvent) {
    e.stopPropagation();
    const { p } = state(),
      mode = (e.target as HTMLElement).dataset.edge;
    set({ selected: c.id, playing: false });
    if (p.tracks[c.lane].locked) return;
    const points = p.clips.filter((o) => o !== c).flatMap((o) => [o.start, end(o)]);
    const align = (t: number) => (snap ? (points.find((n) => Math.abs(t - n) * px < 6) ?? t) : t);
    const group = uid();
    function update(v: PointerEvent) {
      const d = Math.round((v.clientX - e.clientX) / px);
      const limit =
        a && a.kind !== "image" ? c.start + Math.round((a.duration - c.offset) / c.speed) : 1800000;
      const lane = c.lane + Math.round((v.clientY - e.clientY) / 46);
      const allowed = (c.lane < 2 && [0, 1].includes(lane)) || (c.lane >= 4 && [4, 5].includes(lane));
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
      aria-label={"Select " + (a?.name || c.text || c.shape)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          seek(c.start);
          set({ selected: c.id });
        }
      }}
      className={"strip l" + c.lane + (selected ? " chosen" : "")}
      style={{
        left: c.start * px,
        width: Math.max(3, c.len * px),
        backgroundImage:
          c.lane < 3 && a?.thumb
            ? "linear-gradient(#1112,#1c100999),url(" + (a.strip || a.thumb) + ")"
            : undefined,
        backgroundSize: a?.strip
          ? "100% 100%, " + Math.max(72, (a.duration * px) / c.speed) + "px 100%"
          : undefined,
        backgroundPosition: a?.strip ? "0 0, " + (-c.offset * px) / c.speed + "px 0" : undefined,
      }}
      onPointerDown={drag}
    >
      <strong>{a?.name || c.text || c.shape}</strong>
      <canvas height="20" ref={ref} />
      <i data-edge="left" title="Trim start" />
      <i data-edge="right" title="Trim end" />
    </button>
  );
});
export function Timeline({ drop }: { drop: (id: string, lane: number, t: number) => void }) {
  const p = useEditor((s) => s.p),
    selected = useEditor((s) => s.selected),
    t = useEditor((s) => s.t),
    edit = state().edit;
  const [manualZoom, zoom] = useState<number | "fit" | null>(null),
    [viewport, measure] = useState(0),
    [snap, magnet] = useState(true);
  const scroll = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    const el = scroll.current;
    if (el && state().playing && (t * px > el.scrollLeft + el.clientWidth - 140 || t * px < el.scrollLeft))
      el.scrollLeft = t * px - 50;
  }, [t, px]);
  const width = Math.max(space, Math.floor(total * px + 18)),
    step =
      [1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000, 600000].find((ms) => ms * px >= 54) ??
      Math.ceil(54 / px / 60000) * 60000;
  return (
    <section className="timeline">
      <div className="row bar">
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
      <div
        className="scroll"
        ref={scroll}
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
          {[6, 0, 4, 1, 2, 3, 5].map((i) => {
            const track = p.tracks[i];
            const change = (k: keyof typeof track) =>
              edit({ tracks: p.tracks.map((tr, j) => (i === j ? { ...tr, [k]: !tr[k] } : tr)) });
            return (
              <div className="lane" key={i}>
                <div className="laneName">
                  {lanes[i]}
                  <Icon
                    icon={track.locked ? Lock : Unlock}
                    label={"Lock " + lanes[i]}
                    on={track.locked}
                    action={() => change("locked")}
                  />
                  {i < 4 || i === 6 ? (
                    <Icon
                      icon={track.hidden ? EyeOff : Eye}
                      label={"Visibility " + lanes[i]}
                      action={() => change("hidden")}
                    />
                  ) : null}
                  {[0, 1, 2, 4, 5].includes(i) && (
                    <Icon
                      icon={track.muted ? VolumeX : Volume2}
                      label={"Mute " + lanes[i]}
                      action={() => change("muted")}
                    />
                  )}
                </div>
                <fieldset
                  aria-label={lanes[i] + " track"}
                  className="rail"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) =>
                    drop(
                      e.dataTransfer.getData("asset"),
                      i,
                      Math.max(
                        0,
                        Math.round((e.clientX - e.currentTarget.getBoundingClientRect().left) / px),
                      ),
                    )
                  }
                  onPointerDown={(e) => seek((e.clientX - e.currentTarget.getBoundingClientRect().left) / px)}
                >
                  {i === 6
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
          <div className="needle" style={{ left: 122 + t * px }} />
        </div>
      </div>
    </section>
  );
}
