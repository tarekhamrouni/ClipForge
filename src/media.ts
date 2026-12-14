export type Asset = {
  id: string;
  name: string;
  kind: "video" | "audio" | "image";
  duration: number;
  w: number;
  h: number;
  thumb: string;
  squareThumb?: boolean;
  strip?: string;
  peaks: number[];
  peak: number;
};
export const uid = () => crypto.randomUUID() as string;
export const resources = new Map<
  string,
  { url: string; node: HTMLVideoElement | HTMLImageElement; pcm?: AudioBuffer }
>();
export const players = new Map<string, HTMLVideoElement>();
export function release() {
  for (const v of players.values()) v.pause();
  players.clear();
  for (const a of resources.values()) URL.revokeObjectURL(a.url);
  resources.clear();
}
export function signature(bytes: Uint8Array) {
  const s = String.fromCharCode(...bytes.slice(0, 16));
  if (s.startsWith("\x89PNG")) return ["png"];
  if (s.startsWith("\xff\xd8\xff")) return ["jpg", "jpeg"];
  if (s.startsWith("RIFF"))
    return s.slice(8, 12) === "WEBP" ? ["webp"] : s.slice(8, 12) === "WAVE" ? ["wav"] : [];
  if (s.startsWith("\x1aE\xdf\xa3")) return ["webm"];
  if (["ftyp", "moov", "wide", "mdat"].includes(s.slice(4, 8))) return ["mp4", "mov"];
  if (s.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224)) return ["mp3"];
  return [];
}
export function wait(node: HTMLMediaElement | HTMLImageElement, event: string) {
  return new Promise<void>((ok, fail) => {
    const done = (e?: Event) => {
      clearTimeout(timer);
      node.removeEventListener(event, done);
      node.removeEventListener("error", done);
      if (e?.type === event) ok();
      else fail(Error("Cannot decode media. Try H.264 MP4 with AAC."));
    };
    const timer = setTimeout(done, 15000);
    node.addEventListener(event, done);
    node.addEventListener("error", done);
  });
}
export async function inspect(file: File, known?: Asset): Promise<Asset> {
  const ext = file.name.toLowerCase().split(".").pop()!;
  if (file.size > 512 * 1024 ** 2) throw Error("File exceeds 512 MB");
  if (!signature(new Uint8Array(await file.slice(0, 16).arrayBuffer())).includes(ext))
    throw Error("Unsupported or invalid file: " + file.name);
  const kind = ["jpg", "jpeg", "png", "webp"].includes(ext)
    ? "image"
    : ["wav", "mp3"].includes(ext)
      ? "audio"
      : "video";
  if (file.type && !file.type.startsWith(kind + "/") && file.type !== "application/octet-stream")
    throw Error("Mismatched file type");
  const url = URL.createObjectURL(file),
    id = known?.id ?? uid();
  try {
    const node = kind === "image" ? new Image() : document.createElement("video");
    let duration = 5000,
      w = 0,
      h = 0,
      pcm: AudioBuffer | undefined;
    if (node instanceof HTMLImageElement) {
      node.src = url;
      await node.decode();
      w = node.width;
      h = node.height;
    } else {
      node.muted = true;
      node.playsInline = true;
      node.preload = "auto";
      node.src = url;
      await wait(node, "loadeddata");
      duration = Math.round(node.duration * 1000);
      w = node.videoWidth;
      h = node.videoHeight;
      if (!Number.isFinite(duration) || duration < 1 || duration > 1800000)
        throw Error("Use a finite clip of up to 30 minutes");
      if (kind === "video" && !w) throw Error("No playable video stream");
      try {
        pcm = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer());
      } catch {
        if (kind === "audio") throw Error("Unsupported audio codec");
      }
    }
    let thumb = known?.thumb ?? "",
      strip = "",
      peak = 0;
    const peaks: number[] = [];
    if (w && !known?.squareThumb) {
      const c = document.createElement("canvas");
      c.width = c.height = 320;
      const frame = c.getContext("2d")!;
      const scale = 320 / Math.max(w, h);
      frame.fillStyle = "#000";
      frame.fillRect(0, 0, 320, 320);
      frame.drawImage(node, (320 - w * scale) / 2, (320 - h * scale) / 2, w * scale, h * scale);
      thumb = c.toDataURL("image/jpeg", 0.9);
      if (known) Object.assign(known, { thumb, squareThumb: true });
      if (!known && node instanceof HTMLVideoElement && duration > 500) {
        const tiles = Math.min(12, Math.ceil(duration / 1000));
        c.width = tiles * 72;
        c.height = 42;
        const ctx = c.getContext("2d")!;
        try {
          for (let i = 0; i < tiles; i++) {
            if (i) {
              node.currentTime = (i * duration) / tiles / 1000;
              await wait(node, "seeked");
            }
            const scale = Math.max(72 / w, 42 / h);
            ctx.drawImage(
              node,
              (w - 72 / scale) / 2,
              (h - 42 / scale) / 2,
              72 / scale,
              42 / scale,
              72 * i,
              0,
              72,
              42,
            );
          }
          strip = c.toDataURL("image/jpeg", 0.67);
        } catch {
          strip = "";
        }
      }
    }
    if (pcm && !known) {
      for (let channel = 0; channel < pcm.numberOfChannels; channel++) {
        const data = pcm.getChannelData(channel);
        for (let i = 0; i < data.length; i += 960) {
          let m = 0;
          for (let j = i; j < Math.min(i + 960, data.length); j++) m = Math.max(m, Math.abs(data[j]));
          peaks[i / 960] = Math.max(peaks[i / 960] || 0, m);
          peak = Math.max(m, peak);
        }
      }
    }
    resources.set(id, { url, node, pcm });
    return (
      known ?? { id, name: file.name, kind, duration, w, h, thumb, squareThumb: true, strip, peak, peaks }
    );
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
