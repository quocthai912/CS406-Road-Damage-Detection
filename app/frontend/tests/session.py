"""Keep the isolated E2E service alive only while the test runner owns its pipe."""
import os
import sys
import threading
from pathlib import Path

import uvicorn

sys.path.insert(0, str(Path.cwd()))


class TestServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets)
        threading.Thread(target=stop_on_eof, daemon=True).start()
        print("ready", flush=True)


server = TestServer(uvicorn.Config("main:app", host="127.0.0.1", port=8014, access_log=False))


def stop_on_eof():
    os.read(0, 1)
    server.should_exit = True


if __name__ == "__main__":
    with server.config.bind_socket() as sock:

        server.run(sockets=[sock])
