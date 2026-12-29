import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "vite";
export async function startSession(python) {
  const vite = await createServer({
    server: {
      host: "127.0.0.1",
      port: 5174,
      strictPort: true,
      proxy: { "/api": "http://127.0.0.1:8014" },
    },
  });
  const backend = spawn(python, ["-u", "../frontend/tests/session.py"], {
    cwd: "../backend",
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exit = once(backend, "exit");
  async function close() {
    await vite.close();
    backend.stdin.end();
    await exit;
  }
  try {
    await Promise.race([
      once(backend.stdout, "data"),
      exit.then(() => {
        throw Error("Test server failed to start");
      }),
    ]);
    backend.stdout.resume();
    await vite.listen();
    return close;
  } catch (e) {
    await close();
    throw e;
  }
}
