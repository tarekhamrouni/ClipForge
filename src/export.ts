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
export const freeLimits = { resolution: 480, fps: 30, video: 10 };
export const premiumLimits = { resolution: 2160, fps: 60, video: 60 };
export function exportOptions(options: typeof settings, premium: boolean) {
  const limits = premium ? premiumLimits : freeLimits;
  return {
    ...options,
    resolution: Math.min(options.resolution, limits.resolution),
    video: Math.min(options.video, limits.video),
    fps: Math.min(options.fps, limits.fps),
  };
}

export function watermark(canvas: HTMLCanvasElement, seconds: number) {
  const ctx = canvas.getContext("2d")!,
    u = Math.min(canvas.width, canvas.height) / 720;
  ctx.save();
  ctx.scale(u, u);
  ctx.font = '700 23px "Inter Variable", sans-serif';
  const width = ctx.measureText("CutFlint").width + 52;
  // Use video time so the path is independent of frame rate and encoding speed.
  const bounce = (period: number) => Math.abs(1 - ((seconds / period) % 2));
  ctx.translate(
    22 + (canvas.width / u - width - 44) * bounce(7),
    22 + (canvas.height / u - 43 - 44) * bounce(11),
  );
  ctx.fillStyle = "rgba(9,9,9,.72)";
  ctx.beginPath();
  ctx.roundRect(0, 0, width, 43, 10);
  ctx.fill();
  ctx.save();
  ctx.translate(9, 9);
  ctx.scale(0.7, 0.7);
  ctx.fillStyle = "#f45a08";
  ctx.fill(new Path2D("M4 5Q4 1 8 3L22 11L13 18L4 25Z"));
  ctx.fillStyle = "#ff8522";
  ctx.fill(new Path2D("M4 29L23 14L32 19Q35 21 31 23L9 34Q4 36 4 31Z"));
  ctx.fillStyle = "#ff9a32";
  ctx.fill(new Path2D("M28 0L30 5L35 7L30 9L28 14L26 9L21 7L26 5Z"));
  ctx.restore();
  ctx.fillStyle = "#fff";
  ctx.fillText("CutFlint", 36, 30);
  ctx.restore();
}
export const settings = { format: "MP4", resolution: 720, fps: 30, video: 4, audio: 128 };
export async function encode(
  p: Project,
  options: typeof settings,
  signal: AbortSignal,
  progress: (n: number) => void,
  premium = false,
) {
  const opt = exportOptions(options, premium);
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
      if (!premium) watermark(canvas, t);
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
