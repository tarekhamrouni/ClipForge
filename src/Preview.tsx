import { useEffect, useRef, useState } from "react";
import { Play, Pause, Maximize, Scan, RotateCw, Scaling, SkipBack } from "lucide-react";
import {
  type Clip,
  visual,
  paintOrder,
  captionTrack,
  clamp,
  duration,
  end,
  patchClip,
  seek,
  set,
  state,
  time,
  toggle,
  useEditor,
} from "./model";
import { players, uid } from "./media";
import { render, size } from "./render";
import { schedule } from "./audio";
import { Icon } from "./ui";
let audio: AudioContext;
export function Preview({
  c,
  captions,
  busy,
  importFiles,
}: {
  c?: Clip;
  captions: boolean;
  busy: boolean;
  importFiles: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    p = useEditor((s) => s.p),
    playing = useEditor((s) => s.playing),
    t = useEditor((s) => s.t);
  const [zoom, scale] = useState(100),
    [safe, guides] = useState(false);
  const pausedTime = playing ? 0 : t;
  const total = duration(p),
    [w, h] = size(p, Math.min(600, (1200 * Math.min(p.w, p.h)) / Math.max(p.w, p.h)));
  useEffect(() => {
    if (busy) return;
    const canvas = ref.current!;
    const draw = () => {
      void render(canvas, p, Math.min(playing ? state().t : pausedTime, total - 1), playing);
    };
    let frame = 0,
      stop = () => {};
    if (playing) {
      audio ??= new AudioContext();
      void audio.resume();
      const zero = audio.currentTime,
        from = state().t;
      stop = schedule(audio, p, from, zero);
      function tick() {
        const n = Math.round(from + (audio.currentTime - zero) * 1000);
        if (n >= total) {
          set({ playing: false, t: total });
          return;
        }
        set({ t: n });
        draw();
        frame = requestAnimationFrame(tick);
      }
      tick();
    } else {
      draw();
      for (const v of players.values()) {
        v.addEventListener("seeked", draw);
        v.addEventListener("loadeddata", draw);
      }
      void document.fonts.ready.then(() => {
        if (!state().playing && state().p === p) draw();
      });
    }
    return () => {
      stop();
      cancelAnimationFrame(frame);
      for (const v of players.values()) {
        v.pause();
        v.removeEventListener("seeked", draw);
        v.removeEventListener("loadeddata", draw);
      }
    };
  }, [p, playing, pausedTime, busy, total]);
  const target = c && visual(p, c) && t >= c.start && t <= end(c) ? c : undefined;
  function drag(e: React.PointerEvent, mode: string) {
    const rect = ref.current!.getBoundingClientRect(),
      key = uid();
    set({ playing: false });
    const layer =
      target ??
      p.clips.filter((v) => visual(p, v) && t >= v.start && t < end(v)).sort((a, b) => paintOrder(p, b, a))[0];
    if (!captions && layer) set({ selection: [layer.id] });
    function update(v: PointerEvent) {
      const dx = ((v.clientX - e.clientX) / rect.width) * 100,
        dy = ((v.clientY - e.clientY) / rect.height) * 100;
      if (captions && captionTrack(p)?.locked) return;
      if (captions)
        state().edit(
          { style: { ...p.style, x: clamp(p.style.x + dx, 0, 100), y: clamp(p.style.y + dy, 0, 100) } },
          key,
        );
      else if (layer)
        patchClip(
          layer.id,
          mode === "rotate"
            ? { rotate: clamp(layer.rotate + dx * 4, -180, 180) }
            : mode === "scale"
              ? { scale: clamp(layer.scale + dx * 2, 1, 400) }
              : { x: layer.x + dx, y: layer.y + dy },
          key,
        );
    }
    window.addEventListener("pointermove", update);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", update), {
      once: true,
    });
  }
  return (
    <div className="preview">
      <div className="stage">
        <div
          className="screen"
          style={{
            aspectRatio: w + "/" + h,
            width: "min(100%, " + (100 * w) / h + "cqh)",
            transform: "scale(" + zoom / 100 + ")",
          }}
        >
          <canvas ref={ref} width={w} height={h} onPointerDown={(e) => drag(e, "move")} />
          {safe && <div className="safe" />}
          {target && !captions && target.lane >= 1 && (
            <div className="handles" style={{ left: target.x + "%", top: target.y + "%" }}>
              <span title="Drag to rotate" onPointerDown={(e) => drag(e, "rotate")}>
                <RotateCw size={14} />
              </span>
              <span title="Drag to scale" onPointerDown={(e) => drag(e, "scale")}>
                <Scaling size={14} />
              </span>
            </div>
          )}
        </div>
        {!total && (
          <div className="empty">
            <h2>Start your first cut</h2>
            <p>Drop a video here or choose a file.</p>
            <button type="button" className="primary" onClick={importFiles}>
              Import media
            </button>
          </div>
        )}
      </div>
      <div className="row controls">
        <Icon label="Go to start" icon={SkipBack} action={() => seek(0)} />
        <Icon label={playing ? "Pause" : "Play"} icon={playing ? Pause : Play} action={toggle} />
        <small>
          {time(t)} / {time(total)}
        </small>
        <span className="grow" />
        <select aria-label="Preview zoom" value={zoom} onChange={(e) => scale(+e.target.value)}>
          {[50, 75, 100, 125, 150, 200].map((n) => (
            <option key={n} value={n}>
              {n === 100 ? "Fit" : n + "%"}
            </option>
          ))}
        </select>
        <Icon label="Safe zones" icon={Scan} action={() => guides(!safe)} on={safe} />
        <Icon label="Fullscreen" icon={Maximize} action={() => void ref.current?.requestFullscreen()} />
      </div>
    </div>
  );
}
