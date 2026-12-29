import { defineConfig } from "@playwright/test";

// History tests clear their server session. Never reuse a running app.
export default defineConfig({
  globalSetup: "./tests/setup.mjs",
  testDir: "tests",
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:5174",
    reducedMotion: "reduce",
  },
  projects: [
    { name: "history", testMatch: "**/history.spec.ts" },
    {
      name: "regression",
      testIgnore: "**/history.spec.ts",
      dependencies: ["history"],
    },
  ],
});
