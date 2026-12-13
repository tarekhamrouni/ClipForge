import {
  AudioBufferSource,
  CanvasSource,
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  canEncodeVideo,
  canEncodeAudio,
} from "mediabunny";
import { type Project, duration } from "./model";
import { render, size } from "./render";
import { schedule } from "./audio";
export function watermark(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!,
    u = Math.min(canvas.width, canvas.height) / 720;
  ctx.save();
  ctx.translate(canvas.width - 22 * u, canvas.height - 22 * u);
  ctx.scale(u, u);
  ctx.font = '700 23px "Inter Variable", sans-serif';
  const width = ctx.measureText("ClipForge").width + 52;
  ctx.translate(-width, -43);
  ctx.fillStyle = "rgba(13,11,25,.66)";
  ctx.beginPath();
  ctx.roundRect(0, 0, width, 43, 10);
  ctx.fill();
  ctx.fillStyle = "#b498ff";
  ctx.beginPath();
  ctx.moveTo(13, 10);
  ctx.lineTo(31, 21);
  ctx.lineTo(13, 33);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText("ClipForge", 36, 30);
  ctx.restore();
}
export const settings = { format: "MP4", resolution: 720, fps: 30, video: 6, audio: 128 };
export async function encode(
  p: Project,
  opt: typeof settings,
  signal: AbortSignal,
  progress: (n: number) => void,
  premium = false,
) {
  const mp4 = opt.format === "MP4",
    codec = mp4 ? "avc" : "vp9",
    sound = mp4 ? "aac" : "opus";
  const canvas = document.createElement("canvas");
  const [width, height] = size(p, opt.resolution);
  if (Math.max(width, height) > 8192 || width * height > 16800000)
    throw Error("Resolution too large. Reduce the short edge or change the ratio.");
  canvas.width = width;
  canvas.height = height;
  if (
    !(await canEncodeVideo(codec, { width, height, bitrate: opt.video * 1e6 })) ||
    !(await canEncodeAudio(sound, { numberOfChannels: 2, sampleRate: 48000, bitrate: opt.audio * 1000 }))
  )
    throw Error("Your browser can’t export with these settings. Try a different format or a lower resolution.");
  const total = duration(p) / 1000,
    frames = Math.ceil(total * opt.fps);
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, { codec, bitrate: opt.video * 1e6 }),
    audio = new AudioBufferSource({ codec: sound, bitrate: opt.audio * 1000 });
  output.addVideoTrack(video, { frameRate: opt.fps });
  output.addAudioTrack(audio);
  await Promise.all([
    document.fonts.load("400 24px Anton"),
    document.fonts.load('600 24px "Inter Variable"'),
    document.fonts.ready,
  ]);
  await output.start();
  try {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      const t = i / opt.fps;
      if (i % opt.fps === 0) {
        const ctx = new OfflineAudioContext(2, Math.round(Math.min(1, total - t) * 48000), 48000);
        schedule(ctx, p, t * 1000, 0);
        await audio.add(await ctx.startRendering());
      }
      await render(canvas, p, t * 1000, false, true);
      if (!premium) watermark(canvas);
      await video.add(t, Math.min(1 / opt.fps, total - t));
      progress((i + 1) / frames);
    }
    signal.throwIfAborted();
    await output.finalize();
    return new Blob([output.target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" });
  } catch (e) {
    if (output.state === "started") await output.cancel();
    throw e;
  }
}
