import { readFileSync, writeFileSync, unlinkSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Only change the generated copy. Dev and offline setup retain the original ONNX model.
const decoder = "dist/models/Xenova/whisper-tiny/onnx/decoder_model_merged_quantized.onnx";
const data = readFileSync(decoder);
const offset = Math.ceil(data.length / 2);
for (const [i, part] of [data.subarray(0, offset), data.subarray(offset)].entries()) {
  writeFileSync(decoder + ".part" + i, part);
}
unlinkSync(decoder);
for (const file of readdirSync("dist", { recursive: true })) {
  if (statSync(join("dist", file)).size > 25 * 1024 * 1024)
    throw Error("Exceeds the Cloudflare Pages asset limit: " + file);
}
