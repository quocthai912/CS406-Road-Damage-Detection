import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from time import perf_counter

from fastapi import FastAPI, HTTPException, Request

from analysis import Analysis, analyze, read_upload
from history import History, router as history_router
from runtime import Status, load_model, log
from video import Videos
from video_api import router
from video_export import export_router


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
    # A cancelled HTTP request may leave inference running in its worker.
    # Keep a single worker per predictor even in that case.
    app.state.worker = ThreadPoolExecutor(max_workers=1)
    app.state.videos = Videos()
    app.state.history = History(app.state.videos)
    try:
        yield
    finally:
        await app.state.videos.close()
        await app.state.service.task
        await asyncio.to_thread(app.state.worker.shutdown, cancel_futures=True)


app = FastAPI(title="RoadVision", lifespan=lifespan)
app.include_router(router)
app.include_router(history_router)
app.include_router(export_router)


@app.get("/api/model/status")
async def status() -> Status:
    return app.state.service.status


@app.post("/api/model/retry")
async def retry() -> Status:
    return app.state.service.start()


@app.post("/api/image/analyze")
async def analyze_image(request: Request) -> Analysis:
    """Accept one multipart file and optional conf and iou fields between 0 and 1."""
    start = perf_counter()
    service = app.state.service
    if service.status.state != "ready":
        raise HTTPException(503, "The model is not ready. Check model status and retry.")
    async with read_upload(request) as (file, config):
        try:
            result = await asyncio.get_running_loop().run_in_executor(
                app.state.worker, analyze, service.model, file, config, start
            )
            await app.state.history.add_image(result, file.file)
            return result
        except HTTPException:
            raise
        except Exception as exc:
            log.exception("Image analysis failed")
            raise HTTPException(500, "Image analysis failed. Please retry.") from exc
