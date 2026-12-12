import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Modal, Num, Pick } from "./ui";
import { type Project, duration } from "./model";
import { download } from "./media";
import { size } from "./render";
import { usePlan, verify, upgrade } from "./account";
import { settings, encode } from "./export";
export function ExportDialog({ p, close }: { p: Project; close: () => void }) {
  const [o, update] = useState(settings),
    [name, rename] = useState(p.name),
    [progress, tick] = useState(-1),
    [error, fail] = useState(""),
    [file, finish] = useState<Blob>();
  const { premium, checking } = usePlan();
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
              Free · ClipForge watermark{" "}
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
          ).sort((a, b) => a - b)}
          value={o.resolution}
          change={(v) => update({ ...o, resolution: +v })}
        />
        <Pick
          label="Frame rate"
          items={[24, 25, 30, 60]}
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
          label="Video Mbps"
          min={1}
          max={60}
          value={o.video}
          change={(video) => update({ ...o, video })}
        />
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
