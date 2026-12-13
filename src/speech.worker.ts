import { env, pipeline, Tensor } from "@huggingface/transformers";
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = "/models/";
if (import.meta.env.PROD) {
  // Pages serves both halves as static files. Join them only in the transcription worker.
  const decoder = "/models/Xenova/whisper-tiny/onnx/decoder_model_merged_quantized.onnx";
  env.useCustomCache = true;
  env.customCache = {
    async match(path: string) {
      if (path !== decoder) return undefined;
      const parts = await Promise.all(
        [0, 1].map(async (i) => {
          const response = await fetch(decoder + ".part" + i);
          if (!response.ok || response.headers.get("content-type")?.includes("text/html"))
            throw Error("Missing speech model part");
          return response.blob();
        }),
      );
      const model = new Blob(parts, { type: "application/octet-stream" });
      return new Response(model, { headers: { "Content-Length": String(model.size) } });
    },
    async put() {
      /* Static files use the browser HTTP cache. */
    },
  };
}
const wasm = env.backends.onnx.wasm!;
wasm.numThreads = 1;
wasm.wasmPaths = self.location.origin + "/runtime/";
self.onmessage = async ({ data: { audio, language } }) => {
  try {
    self.postMessage({ status: "Loading Whisper Tiny…" });
    const model = await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", {
      dtype: "q8",
      device: "wasm",
    });
    if (!language) {
      self.postMessage({ status: "Detecting language…" });
      const config: { decoder_start_token_id: number; lang_to_id: Record<string, number> } = await (
        await fetch("/models/Xenova/whisper-tiny/generation_config.json")
      ).json();
      const { input_features } = await model.processor(audio.subarray(0, 480000));
      const decoder_input_ids = new Tensor(
        "int64",
        BigInt64Array.of(BigInt(config.decoder_start_token_id)),
        [1, 1],
      );
      const { logits } = await model.model({ input_features, decoder_input_ids });
      const ranking = Object.entries(config.lang_to_id).sort(
        (a, b) => Number(logits.data[b[1]]) - Number(logits.data[a[1]]),
      );
      language = ranking[0][0].slice(2, -2);
    }
    self.postMessage({ status: "Aligning speech locally (" + language + ")…" });
    const result = await model(audio, {
      return_timestamps: "word",
      chunk_length_s: 25,
      stride_length_s: 4,
      ...(language ? { language } : {}),
    });
    const chunks = (Array.isArray(result) ? result[0] : result).chunks ?? [];
    const words = chunks.flatMap(({ text, timestamp: [a, b] }, i) => {
      if (a == null || !text.trim()) return [];
      const start = Math.round(a * 1000),
        end = Math.round((b ?? chunks[i + 1]?.timestamp[0] ?? audio.length / 16000) * 1000);
      return [
        { id: crypto.randomUUID(), segment: "", text: text.trim(), start, end: Math.max(start + 1, end) },
      ];
    });
    if (!words.length) throw Error("No speech detected");
    self.postMessage({ words });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
