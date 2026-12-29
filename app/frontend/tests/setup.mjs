import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { startSession } from "./server.mjs";

// Separate ports and a fresh lifespan prevent test deletes reaching the user's server.
export default async function setup() {
  const path =
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python";
  const executable = fileURLToPath(
    new URL("../../backend/.venv/" + path, import.meta.url),
  );
  const python = existsSync(executable) ? executable : "python";
  execFileSync(python, ["tests/video_fixtures.py"], { stdio: "inherit" });
  return startSession(python);
}
