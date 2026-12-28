import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:5173",
    reducedMotion: "reduce",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --strictPort",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: true,
  },
});
