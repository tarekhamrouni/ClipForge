import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  timeout: 180000,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:5213", channel: process.env.CHROMIUM ? "chromium" : "chrome" },
  webServer: {
    command: process.env.PAGES
      ? "npm run pages:dev"
      : process.env.PRODUCTION
        ? "npm run preview -- --host 127.0.0.1 --port 5213 --strictPort --bypass-lock"
        : "npm run dev -- --host 127.0.0.1 --port 5213 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5213",
    reuseExistingServer: true,
  },
});
