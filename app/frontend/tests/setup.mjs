import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default function setup() {
  const path =
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python";
  const python = fileURLToPath(
    new URL("../../backend/.venv/" + path, import.meta.url),
  );
  execFileSync(
    existsSync(python) ? python : "python",
    [fileURLToPath(new URL("./video_fixtures.py", import.meta.url))],
    { stdio: "inherit" },
  );
}
