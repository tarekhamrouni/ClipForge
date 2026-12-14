import { useEffect, useRef, useState } from "react";
import { CircleHelp, Download } from "lucide-react";
import { Modal, Num, Pick } from "./ui";
import { type Project, duration } from "./model";
import { download } from "./media";
import { size } from "./render";
import { usePlan, verify, upgrade } from "./account";
import { settings, encode, freeLimits, exportOptions } from "./export";
export function ExportDialog({ p, close }: { p: Project; close: () => void }) {
  const [options, update] = useState(settings),
    [guide, showGuide] = useState(false),
    [name, rename] = useState(p.name),
    [progress, tick] = useState(-1),
    [error, fail] = useState(""),
    [file, finish] = useState<Blob>();
  const { premium, checking } = usePlan();
  const o = exportOptions(options, premium);
  const controller = useRef(new AbortController());
  useEffect(() => () => controller.current.abort(), []);
  const running = progress >= 0 && !file;
  function cancel() {
    controller.current.abort();
  }
  async function start() {
    controller.current = new AbortController();
    tick(0);
    fail("");
    try {
      const paid = await verify();
      if (premium && !paid)
        throw Error("Premium could not be verified. Check your subscription before exporting.");
      finish(await encode(p, o, controller.current.signal, tick, paid));
    } catch (e) {
      tick(-1);
      fail(controller.current.signal.aborted ? "Export canceled" : String(e));
    }
  }
  return (
    <Modal title="Export video" close={running ? cancel : close}>
      {!file && !running && (
        <div className="exportPlan">
          {checking ? (
            "Checking membership…"
          ) : premium ? (
            "Premium · No watermark"
          ) : (
            <>
              Free · Up to 480p at 30 fps · Moving CutFlint watermark{" "}
              <button
                type="button"
                className="upgrade"
                onClick={() => {
                  close();
                  upgrade();
                }}
              >
                Remove watermark
              </button>
            </>
          )}
        </div>
      )}
      <fieldset disabled={running || !!file}>
        <label className="field">
          Filename
          <input value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        <Pick
          label="Format"
          items={["MP4", "WebM"]}
          value={o.format}
          change={(format) => update({ ...o, format })}
        />
        <Pick
          label="Short edge"
          items={Array.from(
            new Set([480, 720, 1080, 1440, 2160, ...(p.ratio === "Custom" ? [Math.min(p.w, p.h)] : [])]),
          ).filter((n) => premium || n <= freeLimits.resolution).sort((a, b) => a - b)}
          value={o.resolution}
          change={(v) => update({ ...o, resolution: +v })}
        />
        <Pick
          label="Frame rate"
          items={[24, 25, 30, 60].filter((n) => premium || n <= freeLimits.fps)}
          value={o.fps}
          change={(v) => update({ ...o, fps: +v })}
        />
        <Pick
          label="Quality"
          items={["Compact", "Balanced", "High", "Custom"].filter(
            (n) => n !== "Custom" || ![3, 6, 16].includes(o.video),
          )}
          value={({ 3: "Compact", 6: "Balanced", 16: "High" } as Record<number, string>)[o.video] || "Custom"}
          change={(v) => update({ ...o, video: v === "High" ? 16 : v === "Balanced" ? 6 : 3 })}
        />
        <Num
          label="Bitrate"
          help={
            <button
              type="button"
              className="icon bitrateHelp"
              aria-label="Bitrate guide"
              aria-expanded={guide}
              aria-controls="bitrateGuide"
              onClick={() => showGuide(!guide)}
            >
              <CircleHelp size={17} />
            </button>
          }
          min={1}
          max={60}
          value={o.video}
          change={(video) => update({ ...o, video })}
        />
        <div id="bitrateGuide" hidden={!guide}>
          <p>
            Bitrate is measured in megabits per second (Mbps). Higher settings can preserve more detail and
            increase file size.
          </p>
          <table aria-label="Suggested video bitrates">
            <thead>
              <tr>
                <th>Bitrate</th>
                <th>Recommended for</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>5 Mbps</td>
                <td>Smaller files</td>
              </tr>
              <tr>
                <td>10 Mbps</td>
                <td>Standard 1080p</td>
              </tr>
              <tr>
                <td>15–22 Mbps</td>
                <td>High-quality 1080p, TikTok and Reels</td>
              </tr>
              <tr>
                <td>25–40 Mbps</td>
                <td>1440p</td>
              </tr>
              <tr>
                <td>40–60 Mbps</td>
                <td>4K</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pick
          label="Audio kbps"
          items={[96, 128, 192, 256, 320]}
          value={o.audio}
          change={(v) => update({ ...o, audio: +v })}
        />
      </fieldset>
      <p>
        {size(p, o.resolution).join(" × ")} · Estimated size{" "}
        {(((o.video + o.audio / 1000) * duration(p)) / 8000).toFixed(1)} MB
      </p>
      {error && <p role="alert">{error}</p>}
      {file ? (
        <button
          type="button"
          className="primary wide"
          onClick={() => download(file, (name || "video") + "." + o.format.toLowerCase())}
        >
          <Download size={16} />
          Download video
        </button>
      ) : running ? (
        <>
          <progress value={progress} max="1" />
          <button type="button" className="wide" onClick={cancel}>
            Cancel · {Math.floor(progress * 100)}%
          </button>
        </>
      ) : (
        <button type="button" className="primary wide" disabled={checking} onClick={start}>
          {error ? "Retry" : "Start export"}
        </button>
      )}
    </Modal>
  );
}
