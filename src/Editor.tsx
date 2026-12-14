import { ThemeButton } from "./ThemeButton";
import { useCallback, lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Captions,
  Type,
  Music,
  Layers,
  Blend,
  WandSparkles,
  SlidersHorizontal,
  LayoutTemplate,
  Image as ImageIcon,
  FolderOpen,
  Undo2,
  Redo2,
  Save,
  Upload,
  Download,
  Trash2,
  ArrowLeft,
  Plus,
  Ellipsis,
  Settings2,
  ListVideo,
} from "lucide-react";
import { Logo, Icon, Num, Gallery, Color, Pick } from "./ui";
import {
  type Clip,
  type Kind,
  slot,
  captionTrack,
  visual,
  clip,
  duration,
  end,
  patchClip,
  state,
  useEditor,
  set,
  seek,
} from "./model";
import { inspect, resources } from "./media";
import { save, storeFile } from "./storage";
import { filters, effects, transitions } from "./render";
import { Timeline, shortcuts } from "./Timeline";
import { Properties, Transcript, SilencePanel } from "./Panels";
import { Preview } from "./Preview";
import { AccountButton, UpgradeButton } from "./account";
import { useLayout } from "./Layout";
const ExportDialog = lazy(() => import("./ExportDialog").then((m) => ({ default: m.ExportDialog })));
const tools = {
  Media: FolderOpen,
  Captions,
  Text: Type,
  Audio: Music,
  Transitions: Blend,
  Effects: WandSparkles,
  Filters: SlidersHorizontal,
  Overlays: Layers,
  Templates: LayoutTemplate,
  Background: ImageIcon,
};
const ratios = ["9:16", "16:9", "1:1", "4:5", "Original", "Custom"];
export default function Editor({ leave }: { leave: () => void }) {
  const { divider, rows, columns, narrowColumns, compact, stacked } = useLayout();
  const [pane, openPane] = useState<"left" | "right" | null>(null);
  const [menu, openMenu] = useState(false);
  useEffect(() => openMenu(false), [compact]);
  const p = useEditor((s) => s.p),
    id = useEditor((s) => s.selection.at(-1)),
    undo = useEditor((s) => s.past.length),
    redo = useEditor((s) => s.future.length);
  const [tool, show] = useState("Media"),
    [message, notify] = useState(""),
    [status, statusText] = useState("Saved"),
    [exporting, exportVideo] = useState(false),
    [loading, load] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const c = p.clips.find((v) => v.id === id),
    captions = tool === "Captions" || tool === "Templates";
  const { edit } = state();
  const persist = useCallback(async (snapshot = state().p) => {
    try {
      await save(snapshot);
      if (snapshot === state().p) statusText("Saved");
      return true;
    } catch {
      statusText("Save failed");
      notify("Storage unavailable or full. Free browser storage before leaving.");
      return false;
    }
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 5500);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    statusText("Saving…");
    const timer = setTimeout(() => persist(p), 350);
    return () => clearTimeout(timer);
  }, [p, persist]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persist();
      } else shortcuts(e);
    };
    const flush = () => void persist();
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", flush);
    };
  }, [persist]);
  function add(v: Clip, tracks = state().p.tracks) {
    if (tracks[v.lane]?.locked) return notify("Unlock the layer first");
    edit({ tracks, clips: [...state().p.clips, v] });
    seek(v.start);
    set({ selection: [v.id] });
  }
  function graphic(kind: "text" | "overlay", properties: Partial<Clip>) {
    const { p, t } = state();
    const { lane, tracks } = slot(p, kind, t, 3000);
    add({ ...clip("", lane, t), ...properties }, tracks);
  }
  function insert(id: string, lane?: number, at?: number) {
    const { p, t } = state();
    const a = p.assets.find((a) => a.id === id);
    if (!a) return;
    const overlay = tool === "Overlays" && a.kind === "image";
    const kind: Kind = a.kind === "audio" ? "audio" : overlay ? "overlay" : "media";
    const start = at ?? (overlay ? t : undefined);
    let tracks = p.tracks;
    if (lane === undefined) ({ lane, tracks } = slot(p, kind, start, a.duration));
    const dest = tracks[lane];
    if (
      !dest ||
      !(
        dest.kind === "media" ||
        (dest.kind === "overlay" && a.kind !== "audio") ||
        (dest.kind === "audio" && a.kind === "audio")
      )
    )
      return notify("Drop on a media layer or add a new layer.");
    if (dest.locked) return notify("Unlock the layer first");
    const pos = start ?? Math.max(0, ...p.clips.filter((v) => v.lane === lane).map(end));
    if (p.clips.some((v) => v.lane === lane && pos < end(v) && pos + a.duration > v.start))
      ({ lane, tracks } = slot(p, kind, pos, a.duration));
    add(
      { ...clip(id, lane, pos, a.duration), fit: overlay ? "Fit" : "Fill", scale: overlay ? 40 : 100 },
      tracks,
    );
  }
  function timedEffect(effect: string, at = state().t, lane?: number) {
    const { p, selection } = state();
    if (!effects.includes(effect) || effect === "None") return;
    const candidates = p.clips.filter(
      (v) =>
        visual(p, v) && v.asset && (lane === undefined || v.lane === lane) && v.start <= at && at < end(v),
    );
    const target = candidates.find((v) => v.id === selection.at(-1)) ?? candidates.sort((a, b) => b.lane - a.lane)[0];
    if (!target) return notify("Drop an effect on a video or image, or move the playhead over one.");
    if (p.tracks[target.lane].locked) return notify("Unlock the layer first");
    const len = Math.min(2000, end(target) - at);
    const dest = slot(p, "effects", at, len, target.lane);
    add({ ...clip("", dest.lane, at, len), effect }, dest.tracks);
    if (stacked) openPane(null);
  }
  async function upload(files: File[], lane?: number, at?: number) {
    for (const f of files) {
      load("Reading " + f.name);
      try {
        const a = await inspect(f);
        await storeFile(a.id, f);
        const first = !state().p.assets.some((item) => item.w);
        edit({
          assets: [...state().p.assets, a],
          ...(first && a.w ? { ratio: "Original", w: a.w, h: a.h } : {}),
        });
        insert(a.id, lane, at);
        if (at !== undefined) at += a.duration;
        if (a.kind === "video" && !resources.get(a.id)?.pcm)
          notify("No decodable audio. This clip will be silent.");
      } catch (err) {
        notify(String(err));
      }
    }
    load("");
  }
  function ratio(v: string) {
    if (v === "Custom") {
      edit({ ratio: v });
      show("Background");
      openPane("left");
      openMenu(false);
      return;
    }
    if (v === "Original") {
      const a = p.assets.find((a) => a.w);
      if (!a) {
        notify("Import a visual source first");
        return;
      }
      edit({ ratio: v, w: a.w, h: a.h });
      return;
    }
    const [w, h] = v.split(":").map(Number);
    edit({ ratio: v, w: w * 120, h: h * 120 });
  }
  function panel() {
    if (tool === "Captions")
      return c?.asset ? (
        <Transcript key={c.id} c={c} notify={notify} />
      ) : (
        <p>Select a video or audio clip to caption.</p>
      );
    if (tool === "Templates")
      return (
        <fieldset disabled={captionTrack(p)?.locked}>
          <p>Choose a look for all captions.</p>
          <Gallery
            value={p.style.preset}
            choose={(style) => {
              edit({ style });
              if (!p.clips.some((c) => c.words.length))
                notify("Style saved. Add speech or import subtitles under Captions.");
            }}
          />
        </fieldset>
      );
    if (tool === "Background")
      return (
        <>
          <Color label="Canvas" value={p.bg} change={(bg) => edit({ bg })} />
          <label className="field">
            Blur behind fitted video
            <input type="checkbox" checked={p.blur} onChange={() => edit({ blur: !p.blur })} />
          </label>
          {p.ratio === "Custom" &&
            (["w", "h"] as const).map((k) => (
              <Num
                key={k}
                label={k === "w" ? "Width" : "Height"}
                value={p[k]}
                min={240}
                max={4096}
                step={2}
                change={(v) => edit({ [k]: v }, k)}
              />
            ))}
          <p>Export scales the canvas to the selected short edge.</p>
        </>
      );
    if (tool === "Text")
      return (
        <>
          {["Title", "Custom text", "🔥", "✨", "❤️"].map((text) => (
            <button type="button" className="wide" key={text} onClick={() => graphic("text", { text })}>
              <Plus size={16} />
              {text}
            </button>
          ))}
        </>
      );
    if (tool === "Effects")
      return (
        <>
          <p>
            Drag an effect onto a clip or tap to add it at the playhead. Drag its edges to adjust the
            duration.
          </p>
          {effects
            .filter((v) => v !== "None")
            .map((v) => (
              <button
                type="button"
                className="wide effectTile"
                key={v}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-cutflint-effect", v);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => timedEffect(v)}
              >
                <WandSparkles size={15} />
                {v}
              </button>
            ))}
          {c?.asset && c.effect !== "None" && (
            <button type="button" onClick={() => patchClip(c.id, { effect: "None" })}>
              Remove full clip effect
            </button>
          )}
        </>
      );
    if (["Filters", "Transitions"].includes(tool)) {
      if (!c?.asset || !visual(p, c)) return <p>Select a video or image first.</p>;
      const k = tool === "Filters" ? "filter" : "transition";
      return (
        <fieldset disabled={p.tracks[c.lane].locked}>
          {(k === "filter" ? filters : transitions).map((v) => (
            <button
              type="button"
              className={"wide " + (c[k] === v ? "on" : "")}
              key={v}
              onClick={() => patchClip(c.id, { [k]: v })}
            >
              {v}
            </button>
          ))}
          {k === "transition" && (
            <>
              <Num
                label="Length ms"
                value={c.transitionMs}
                min={50}
                max={3000}
                change={(transitionMs) => patchClip(c.id, { transitionMs })}
              />
              <p>Applied at clip start. Overlap clips on different layers for a crossfade.</p>
            </>
          )}
        </fieldset>
      );
    }
    return (
      <>
        {tool === "Overlays" && (
          <div className="row">
            {["Circle", "Rectangle"].map((shape) => (
              <button type="button" key={shape} onClick={() => graphic("overlay", { shape })}>
                + {shape}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="wide primary" onClick={() => input.current?.click()}>
          <Upload size={15} />
          Import {tool === "Audio" ? "music" : tool === "Overlays" ? "image" : "media"}
        </button>
        {loading && <p>{loading}</p>}
        {tool === "Audio" && c && <SilencePanel key={c.id} c={c} />}
        {tool === "Media" && !p.assets.length && (
          <p>
            Drop MP4, MOV, WebM, MP3, WAV, PNG, JPG or WebP. Clips are added to the timeline automatically.
          </p>
        )}
        <div className="library">
          {p.assets
            .filter((a) => tool !== "Audio" || a.kind === "audio")
            .map((a) => (
              <div key={a.id}>
                <button
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.clearData();
                    e.dataTransfer.setData("application/x-cutflint-asset", a.id);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => insert(a.id)}
                  title={"Add " + a.name}
                >
                  {a.thumb ? <img draggable={false} src={a.thumb} alt="" /> : <Music />}
                  <strong>{a.name}</strong>
                  <small>{(a.duration / 1000).toFixed(1)}s</small>
                </button>
                <Icon
                  icon={Trash2}
                  label={"Remove " + a.name}
                  action={() => {
                    if (p.clips.some((v) => v.asset === a.id && p.tracks[v.lane].locked)) {
                      notify("Unlock affected tracks first");
                      return;
                    }
                    if (confirm("Remove this source and all of its clips?"))
                      edit({
                        assets: p.assets.filter((v) => v !== a),
                        clips: p.clips.filter((v) => v.asset !== a.id),
                      });
                  }}
                />
              </div>
            ))}
        </div>
      </>
    );
  }
  return (
    <div
      role="application"
      aria-label="CutFlint editor"
      className={"editor" + (compact ? " compact" : "") + (stacked ? " stacked" : "")}
      style={{ gridTemplateRows: rows }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (
          !e.dataTransfer.getData("application/x-cutflint-asset") &&
          !e.dataTransfer.getData("application/x-cutflint-effect") &&
          e.dataTransfer.files.length
        )
          void upload(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        type="file"
        ref={input}
        hidden
        multiple
        aria-label="Media files"
        accept={
          tool === "Audio"
            ? ".mp3,.wav"
            : tool === "Overlays"
              ? ".png,.jpg,.jpeg,.webp"
              : ".mp4,.mov,.webm,.mp3,.wav,.png,.jpg,.jpeg,.webp"
        }
        onChange={(e) => {
          void upload(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <header className="row">
        <Icon
          icon={ArrowLeft}
          label="Projects"
          action={async () => {
            if (await persist()) leave();
          }}
        />
        <Logo />
        {compact && <Icon icon={Ellipsis} label="Project options" on={menu} action={() => openMenu(!menu)} />}
        <div className="editorOptions" hidden={compact && !menu}>
          <input
            aria-label="Project name"
            value={p.name}
            onChange={(e) => edit({ name: e.target.value }, "name")}
          />
          <Icon icon={Save} label="Save project" action={() => void persist()} />
          <small>{status}</small>
          <span className="grow" />
          <UpgradeButton />
          <ThemeButton />
          <AccountButton />
          <Pick label="Ratio" items={ratios} value={p.ratio} change={ratio} />
        </div>
        {compact && <span className="grow" />}
        <Icon icon={Undo2} label="Undo" action={state().undo} disabled={!undo} />
        <Icon icon={Redo2} label="Redo" action={state().redo} disabled={!redo} />
        <button
          type="button"
          aria-label="Export video"
          className="primary"
          disabled={!duration(p)}
          onClick={() => {
            set({ playing: false });
            exportVideo(true);
          }}
        >
          <Download size={15} />
          <span>{stacked ? "Export" : "Export video"}</span>
        </button>
      </header>
      {menu && compact && (
        <button
          type="button"
          className="menuShade"
          aria-label="Close project options"
          onClick={() => openMenu(false)}
        />
      )}
      <main style={{ gridTemplateColumns: compact ? narrowColumns(pane) : columns }}>
        <nav
          aria-label="Editing tools"
          onWheel={(event) => {
            if (stacked && !event.deltaX && !event.ctrlKey) event.currentTarget.scrollLeft += event.deltaY;
          }}
        >
          {stacked && (
            <button type="button" className={!pane ? "on" : ""} onClick={() => openPane(null)}>
              <ListVideo size={19} />
              Timeline
            </button>
          )}
          {compact && (
            <button
              type="button"
              className={pane === "right" ? "on" : ""}
              onClick={() => openPane(pane === "right" ? null : "right")}
            >
              <Settings2 size={19} />
              Properties
            </button>
          )}
          {Object.entries(tools).map(([v, I]) => (
            <button
              type="button"
              key={v}
              className={tool === v && (!compact || pane === "left") ? "on" : ""}
              onClick={() => {
                openPane(tool === v && pane === "left" ? null : "left");
                show(v);
              }}
            >
              <I size={19} />
              {v}
            </button>
          ))}
        </nav>
        <aside hidden={compact && pane !== "left"}>
          <h3>{tool}</h3>
          {panel()}
        </aside>
        {(!compact || (pane && !stacked)) && divider("left")}
        <Preview c={c} captions={captions} busy={exporting} importFiles={() => input.current?.click()} />
        {!compact && divider("right")}
        <aside hidden={compact && pane !== "right"}>
          <Properties c={c} captions={captions} />
        </aside>
      </main>
      {divider("timeline")}
      <div className="timelineSlot" hidden={stacked && !!pane}>
        <Timeline drop={insert} effect={timedEffect} files={upload} />
      </div>
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
      {exporting && (
        <Suspense fallback={<div className="toast">Preparing export…</div>}>
          <ExportDialog p={p} close={() => exportVideo(false)} />
        </Suspense>
      )}
    </div>
  );
}
