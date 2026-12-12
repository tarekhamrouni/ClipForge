import { defineConfig } from "vite";
export default defineConfig({
  worker: { format: "es" },
  optimizeDeps: { include: ["@huggingface/transformers", "mediabunny", "zustand", "lucide-react", "idb"] },
});
