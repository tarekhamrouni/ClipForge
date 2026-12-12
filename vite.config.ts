import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "NEXT_PUBLIC_SUPABASE_");
  return {
    define: {
      "import.meta.env.VITE_STRIPE_PREVIEW": JSON.stringify(process.env.VERCEL_ENV === "preview"),
      "import.meta.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(env.NEXT_PUBLIC_SUPABASE_URL || ""),
      "import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
      ),
    },
    worker: { format: "es" },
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
