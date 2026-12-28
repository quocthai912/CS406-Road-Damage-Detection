import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI

from runtime import Status, load_model, log


class ModelService:
    def __init__(self):
        self.status = Status(state="loading")
        self.model = None
        self.task = None

    def start(self):
        # Both endpoints and lifespan run on one event loop. No await before assignment.
        if self.model is None and (self.task is None or self.task.done()):
            self.status = Status(state="loading")
            self.task = asyncio.create_task(self._load())
        return self.status

    async def _load(self):
        try:
            self.model, self.status = await asyncio.to_thread(load_model)
        except Exception:
            log.exception("Could not initialize RoadVision")
            self.status = Status(state="error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.service = ModelService()
    app.state.service.start()
    yield
    await app.state.service.task


app = FastAPI(title="RoadVision", lifespan=lifespan)


@app.get("/api/model/status")
async def status() -> Status:
    return app.state.service.status


@app.post("/api/model/retry")
async def retry() -> Status:
    return app.state.service.start()
