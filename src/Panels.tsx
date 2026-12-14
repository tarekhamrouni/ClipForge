import { MonthlyPrice } from "./MonthlyPrice";
import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Scissors, Combine, AudioLines } from "lucide-react";
import {
  type Clip,
  captionTrack,
  slot,
  effectLimit,
  type Style,
  type Word,
  clip,
  cut,
  end,
  local,
  patchClip,
  replace,
  seek,
  set,
  state,
  time,
  useEditor,
  source,
} from "./model";
import { Color, Icon, Num, Pick } from "./ui";
import { download, resources, uid } from "./media";
import { modes, motions } from "./captions";
import { group, readSubs, transcribe, writeSubs } from "./subtitles";
import { silence } from "./audio";
export type Notify = (s: string) => void;
export function StylePanel({
  s,
  update,
  title = false,
}: {
  s: Style;
  update: (s: Style) => void;
  title?: boolean;
}) {
  function change(k: keyof Style, v: number | string | boolean) {
    update({ ...s, [k]: v });
  }
  const n = (label: string, k: keyof Style, min: number, max: number, step = 1) => (
    <Num label={label} value={Number(s[k])} min={min} max={max} step={step} change={(v) => change(k, v)} />
  );
  const pick = (label: string, k: keyof Style, items: string[]) => (
    <Pick label={label} value={String(s[k])} items={items} change={(v) => change(k, v)} />
  );
  const color = (label: string, k: keyof Style) => (
    <Color label={label} value={String(s[k])} change={(v) => change(k, v)} />
  );
  return (
    <>
      {!title && (
        <>
          {pick("Mode", "mode", modes)}
          {n("Position X", "x", 0, 100)}
          {n("Position Y", "y", 0, 100)}
        </>
      )}
      {pick("Font", "font", ["Anton", "Inter Variable", "Arial", "Georgia", "Courier New", "Impact"])}
      {n("Size", "size", 2, 36, 0.5)}
      {n("Weight", "weight", 100, 900, 100)}
      {color("Text", "color")}
      {!title && (
        <>
          {color("Active word", "active")}
          {color("Past words", "past")}
        </>
      )}
      <details>
        <summary>Layout</summary>
        {n("Width", "width", 10, 100)}
        {n("Letter space", "spacing", -0.05, 0.4, 0.01)}
        {n("Line height", "line", 0.8, 2, 0.05)}
        {pick("Align", "align", ["left", "center", "right"])}
        {!title && (
          <>
            {n("Max lines", "lines", 1, 5)}
            {n("Group size", "max", 1, 12)}
          </>
        )}
        <label className="field">
          Uppercase
          <input type="checkbox" checked={s.upper} onChange={() => change("upper", !s.upper)} />
        </label>
      </details>
      <details>
        <summary>Stroke & background</summary>
        {color("Stroke", "stroke")}
        {n("Thickness", "outline", 0, 0.3, 0.01)}
        {n("Shadow", "shadow", 0, 1, 0.01)}
        {n("Offset", "offset", -0.5, 0.5, 0.01)}
        {color("Background", "bg")}
        {n("Opacity", "alpha", 0, 100)}
        {n("Radius", "radius", 0, 100)}
      </details>
      <details>
        <summary>Animation</summary>
        {pick("Enter", "enter", motions)}
        {pick("Exit", "exit", motions)}
        {!title && pick("Active", "motion", motions)}
        {n("Intensity", "intensity", 0, 90)}
        {n("Time (ms)", "ms", 20, 1200, 10)}
      </details>
    </>
  );
}
export function Properties({ c, captions }: { c?: Clip; captions: boolean }) {
  const p = useEditor((s) => s.p);
  if (c && p.tracks[c.lane].kind === "effects") {
    const limit = effectLimit(p, c);
    return (
      <>
        <h3>{c.effect} effect</h3>
        <fieldset disabled={p.tracks[c.lane].locked}>
          <Num
            label="Start (s)"
            value={c.start / 1000}
            step={0.01}
            max={Math.max(0, limit - c.len) / 1000}
            change={(v) => patchClip(c.id, { start: Math.round(v * 1000) }, c.id + "start")}
          />
          <Num
            label="Duration (s)"
            value={c.len / 1000}
            step={0.01}
            min={0.01}
            max={Math.max(10, limit - c.start) / 1000}
            change={(v) => patchClip(c.id, { len: Math.round(v * 1000) }, c.id + "length")}
          />
          <button
            type="button"
            className="wide"
            onClick={() => {
              state().edit({ clips: p.clips.filter((v) => v.id !== c.id) });
              set({ selected: "" });
            }}
          >
            Remove effect
          </button>
        </fieldset>
      </>
    );
  }
  if (captions)
    return (
      <>
        <h3>Caption style</h3>
        <fieldset disabled={captionTrack(p)?.locked}>
          <StylePanel s={p.style} update={(style) => state().edit({ style }, "captions")} />
        </fieldset>
      </>
    );
  if (!c)
    return (
      <>
        <h3>Properties</h3>
        <p>Select a clip to adjust its appearance, timing or audio.</p>
      </>
    );
  const change = (patch: Partial<Clip>) => patchClip(c.id, patch, c.id + Object.keys(patch)[0]);
  const num = (label: string, k: keyof Clip, min = 0, max = 100, step = 1) => (
    <Num
      label={label}
      value={Number(c[k])}
      min={min}
      max={max}
      step={step}
      change={(v) => change({ [k]: v })}
    />
  );
  const toggle = (label: string, k: keyof Clip) => (
    <button type="button" className={c[k] ? "on" : ""} onClick={() => change({ [k]: !c[k] })}>
      {label}
    </button>
  );
  const a = p.assets.find((a) => a.id === c.asset);
  return (
    <>
      <h3>{a?.name || c.shape || "Text"}</h3>
      <fieldset disabled={p.tracks[c.lane].locked}>
        {c.text !== "" || p.tracks[c.lane].kind === "text" ? (
          <>
            <textarea aria-label="Title" value={c.text} onChange={(e) => change({ text: e.target.value })} />
            <StylePanel s={c.style} title update={(style) => change({ style })} />
          </>
        ) : null}
        {c.shape && (
          <Color
            label="Fill"
            value={c.style.color}
            change={(color) => change({ style: { ...c.style, color } })}
          />
        )}
        {p.tracks[c.lane].kind !== "audio" && a?.kind !== "audio" && (
          <>
            <details open>
              <summary>Transform</summary>
              {num("Position X", "x", -50, 150)}
              {num("Position Y", "y", -50, 150)}
              {num("Scale", "scale", 1, 400)}
              {num("Rotate", "rotate", -180, 180)}
              {num("Opacity", "opacity")}
              {a && (
                <>
                  <Pick
                    label="Sizing"
                    value={c.fit}
                    items={["Fill", "Fit"]}
                    change={(fit) => change({ fit })}
                  />
                  {num("Crop X", "cropX", 0, 90)}
                  {num("Crop Y", "cropY", 0, 90)}
                  <div className="row">
                    {toggle("Flip X", "flipX")}
                    {toggle("Flip Y", "flipY")}
                  </div>
                </>
              )}
            </details>
            {a && (
              <details>
                <summary>Color adjustments</summary>
                {num("Brightness", "brightness", 0, 200)}
                {num("Contrast", "contrast", 0, 200)}
                {num("Saturation", "saturation", 0, 250)}
                {num("Exposure", "exposure", -3, 3, 0.1)}
                {num("Warmth", "temp", -100, 100)}
                {num("Tint", "tint", -90, 90)}
              </details>
            )}
          </>
        )}
        {a && a.kind !== "image" && (
          <Num
            label="Speed"
            min={0.25}
            max={4}
            step={0.05}
            value={c.speed}
            change={(speed) => change({ speed, len: Math.max(1, Math.round((c.len * c.speed) / speed)) })}
          />
        )}
        {num("Fade in ms", "fadeIn", 0, c.len)}
        {num("Fade out ms", "fadeOut", 0, c.len)}
        {a && resources.get(a.id)?.pcm && (
          <>
            <h3>Audio</h3>
            {num("Volume %", "volume", 0, 300)}
            <div className="row wrap">
              {toggle("Mute", "mute")}
              {toggle("Duck music", "duck")}
              <button
                type="button"
                disabled={!a.peak}
                onClick={() => change({ volume: Math.min(300, Math.round(95 / a.peak)) })}
              >
                Normalize
              </button>
              {p.tracks[c.lane].kind !== "audio" && a.kind === "video" && (
                <button
                  type="button"
                  onClick={() => {
                    const { lane, tracks } = slot(p, "audio", c.start, c.len);
                    const next = {
                      ...clip(a.id, lane, c.start, c.len),
                      offset: c.offset,
                      speed: c.speed,
                      volume: c.volume,
                      fadeIn: c.fadeIn,
                      fadeOut: c.fadeOut,
                    };
                    state().edit({
                      tracks,
                      clips: [...p.clips.map((v) => (v === c ? { ...c, mute: true } : v)), next],
                    });
                    set({ selected: next.id });
                  }}
                >
                  Detach audio
                </button>
              )}
            </div>
          </>
        )}
      </fieldset>
    </>
  );
}
export function SilencePanel({ c }: { c: Clip }) {
  const [db, threshold] = useState(-36),
    [min, minimum] = useState(500),
    [pad, padding] = useState(90);
  const [skip, exclude] = useState<number[]>([]);
  const a = state().p.assets.find((a) => a.id === c.asset);
  if (!a?.peaks.length) return <p>Select a clip with audio to find quiet sections.</p>;
  const cuts = silence(c, a.peaks, db, min, pad);
  const approved = cuts.filter(([a]) => !skip.includes(a));
  return (
    <>
      <h3>Remove silence</h3>
      <Num label="Threshold dB" value={db} min={-65} max={-8} change={threshold} />
      <Num label="Minimum ms" value={min} min={100} max={2500} change={minimum} />
      <Num label="Padding ms" value={pad} max={500} change={padding} />
      <p>Raise the threshold to detect more pauses. Click a time to listen.</p>
      {cuts.map(([a, b]) => (
        <div className="row" key={a}>
          <input
            type="checkbox"
            aria-label="Include cut"
            checked={!skip.includes(a)}
            onChange={() => exclude(skip.includes(a) ? skip.filter((x) => x !== a) : [...skip, a])}
          />
          <button
            type="button"
            onClick={() => {
              seek(a);
              set({ playing: true });
            }}
          >
            {time(a)} – {time(b)}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="primary wide"
        disabled={!approved.length || state().p.tracks[c.lane].locked}
        onClick={() => {
          const parts = cut(c, approved);
          state().edit(replace(state().p, c, parts, true));
          set({ selected: parts[0]?.id || "", playing: false });
        }}
      >
        Remove {approved.length} pauses
      </button>
    </>
  );
}
import { upgrade, usePlan, verify } from "./account";
export function Transcript({ c, notify }: { c: Clip; notify: Notify }) {
  const p = useEditor((s) => s.p),
    t = useEditor((s) => s.t),
    [lang, language] = useState("Auto detect"),
    [query, search] = useState(""),
    [replacement, sub] = useState(""),
    [status, busy] = useState("");
  const abort = useRef(new AbortController()),
    active = useRef<HTMLDivElement>(null);
  useEffect(() => () => abort.current.abort(), []);
  const now = source(c, t);
  const current = c.words.find((w) => now >= w.start && now < w.end);
  useEffect(() => {
    if (current && state().playing) active.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const update = (words: Word[]) => patchClip(c.id, { words: [...words].sort((a, b) => a.start - b.start) });
  const pcm = resources.get(c.asset)?.pcm;
  const add = (start: number, segment = uid()) => {
    const at = Math.round(Math.max(c.offset, Math.min(start, source(c, end(c)) - 1)));
    const hit = c.words.find((w) => w.start <= at && at < w.end);
    const from = hit ? Math.max(hit.start + 1, at) : at;
    const until = hit?.end ?? Math.min(from + 300, c.words.find((w) => w.start > from)?.start ?? Infinity);
    if (until <= from) {
      notify("Move the playhead to a longer interval");
      return;
    }
    update([
      ...c.words.map((w) => (w === hit ? { ...w, end: from } : w)),
      { text: "Word", start: from, end: until, segment, id: uid() },
    ]);
  };
  const premium = usePlan((s) => s.premium);
  async function generate() {
    if (!(await verify())) {
      upgrade();
      return;
    }
    if (!pcm || (c.words.length && !confirm("Replace captions for this clip?"))) return;
    abort.current = new AbortController();
    busy("Extracting audio…");
    set({ playing: false });
    try {
      const words = await transcribe(
        pcm,
        lang === "Auto detect" ? "" : lang.toLowerCase(),
        busy,
        abort.current.signal,
      );
      update(group(words, p.style.max));
      seek(Math.max(c.start, local(c, words.find((w) => w.end > c.offset)?.start ?? c.offset)));
    } catch (e) {
      notify(String(e));
    } finally {
      busy("");
    }
  }
  return (
    <fieldset disabled={captionTrack(p)?.locked || p.tracks[c.lane].locked}>
      <Pick
        label="Language"
        items={[
          "Auto detect",
          "English",
          "Swedish",
          "Spanish",
          "Arabic",
          "French",
          "German",
          "Portuguese",
          "Italian",
        ]}
        value={lang}
        change={language}
      />
      {status ? (
        <button type="button" className="wide" onClick={() => abort.current.abort()}>
          {status} · Cancel
        </button>
      ) : (
        <button type="button" className="primary wide" disabled={!pcm} onClick={generate}>
          <AudioLines size={16} />
          Generate Auto Captions
        </button>
      )}
      {!premium && <small>Premium · <MonthlyPrice />/month. Manual captions and subtitle import are free.</small>}
      {!pcm && <p>No decodable speech track.</p>}
      <div className="row wrap">
        <label className="button">
          Import subtitles
          <input
            aria-label="Import subtitles"
            type="file"
            hidden
            accept=".srt,.vtt"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const words = readSubs(await file.text());
                update(words);
                seek(Math.max(c.start, local(c, words.find((w) => w.end > c.offset)?.start ?? c.offset)));
              } catch (err) {
                notify(String(err));
              }
            }}
          />
        </label>
        {["SRT", "VTT"].map((fmt) => (
          <button
            type="button"
            key={fmt}
            disabled={!p.clips.some((c) => c.words.length)}
            onClick={() =>
              download(new Blob([writeSubs(p, fmt === "VTT")]), p.name + "." + fmt.toLowerCase())
            }
          >
            {fmt}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" onClick={() => add(Math.max(0, Math.round(now)))}>
          + Word
        </button>
        <button type="button" onClick={() => update(group(c.words, p.style.max))}>
          Regroup · {p.style.max}
        </button>
      </div>
      {c.words.length > 0 && (
        <>
          <div className="row">
            <input placeholder="Find" value={query} onChange={(e) => search(e.target.value)} />
            <input placeholder="Replace" value={replacement} onChange={(e) => sub(e.target.value)} />
            <button
              type="button"
              disabled={!query}
              onClick={() =>
                update(c.words.map((w) => ({ ...w, text: w.text.replaceAll(query, replacement) })))
              }
            >
              All
            </button>
          </div>
          <small>Source times in milliseconds</small>
        </>
      )}
      {c.words.map((w, i) => {
        if (w.end <= c.offset || w.start >= source(c, end(c))) return null;
        if (query && !w.text.toLowerCase().includes(query.toLowerCase())) return null;
        const prev = c.words[i - 1];
        const patch = (v: Partial<Word>) => update(c.words.map((o) => (o === w ? { ...o, ...v } : o)));
        return (
          <div
            key={w.id}
            className={
              "word " + (current === w ? "active " : "") + (prev?.segment === w.segment ? "" : "break")
            }
            ref={current === w ? active : null}
          >
            <div className="row">
              <input
                aria-label="Word"
                value={w.text}
                onFocus={() => seek(Math.max(c.start, local(c, w.start)))}
                onChange={(e) => patch({ text: e.target.value })}
              />
              <Icon icon={Plus} label="Insert after" action={() => add(w.end, w.segment)} />
              {prev && (
                <Icon
                  icon={prev.segment === w.segment ? Scissors : Combine}
                  label={prev.segment === w.segment ? "Split phrase" : "Merge phrase"}
                  action={() => {
                    const segment = prev.segment === w.segment ? uid() : prev.segment;
                    update(
                      c.words.map((o, j) => (j >= i && o.segment === w.segment ? { ...o, segment } : o)),
                    );
                  }}
                />
              )}
              <Icon icon={Trash2} label="Delete word" action={() => update(c.words.filter((o) => o !== w))} />
            </div>
            <div className="row">
              {(["start", "end"] as const).map((k) => (
                <input
                  key={k}
                  type="number"
                  aria-label={"Word " + k}
                  min={0}
                  value={w[k]}
                  onChange={(e) =>
                    patch({
                      [k]:
                        k === "start"
                          ? Math.max(0, Math.min(w.end - 1, +e.target.value))
                          : Math.max(w.start + 1, +e.target.value),
                    })
                  }
                />
              ))}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
