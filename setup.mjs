import { copyFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
mkdirSync("public/runtime", { recursive: true });
for (const ext of ["wasm", "mjs"]) {
  const name = "ort-wasm-simd-threaded.jsep." + ext;
  copyFileSync("node_modules/onnxruntime-web/dist/" + name, "public/runtime/" + name);
}
const model = "Xenova/whisper-tiny";
mkdirSync("public/models/" + model + "/onnx", { recursive: true });
for (const file of [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "generation_config.json",
  "preprocessor_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
]) {
  const path = "public/models/" + model + "/" + file;
  if (existsSync(path)) continue;
  const r = await fetch(
    "https://huggingface.co/" + model + "/resolve/5332fcc35e32a33b86612b9a57a89be7906102b1/" + file,
  );
  if (!r.ok) throw Error("Model download failed " + file);
  writeFileSync(path, new Uint8Array(await r.arrayBuffer()));
}
