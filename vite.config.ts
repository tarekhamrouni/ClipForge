import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "NEXT_PUBLIC_SUPABASE_");
  return {
    define: {
      "import.meta.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(env.NEXT_PUBLIC_SUPABASE_URL || ""),
      "import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
      ),
    },
    worker: {
      format: "es",
      // The inference worker and setup.mjs use the same local ONNX binary.
      rollupOptions: {
        output: {
          assetFileNames: (asset) => asset.names.includes("ort-wasm-simd-threaded.jsep.wasm")
            ? "runtime/[name][extname]"
            : "assets/[name]-[hash][extname]",
        },
      },
    },
    optimizeDeps: {
      include: [
        "@huggingface/transformers",
        "mediabunny",
        "zustand",
        "lucide-react",
        "idb",
        "@supabase/supabase-js",
      ],
    },
  };
});
