"""Session-scoped jobs. Only the event loop admits, cancels and commits jobs."""
import asyncio
import json
import os
import shutil
from datetime import datetime, timezone
from itertools import islice
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from time import monotonic
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field

from analysis import Settings, detections
from runtime import CONFIG, LABELS, log
from video_media import Video, oriented, read_source

TERMINAL = {"completed", "cancelled", "failed"}
EXPIRY = 2 * 60 * 60
SESSION_BYTES = int(os.getenv("RV_SESSION_MIB", "4096")) * 1024**2


class Start(BaseModel, extra="forbid"):
    id: UUID
    video_id: UUID
    conf: float = Field(default=0.2212, ge=0, le=1)
    iou: float = Field(default=0.60, ge=0, le=1)


class Stats(BaseModel):
    frames_with_detections: int = 0
    total_detections: int = 0
    average_confidence: float | None = None
    class_frames: list[int] = Field(default_factory=lambda: [0] * len(LABELS))


def predict(model, image, config, stop):
    # Runs on exactly the same single-thread executor as image analysis.
    if stop.is_set():
        return []
    predictor = model.predictor
    try:
        result, = model.predict(
            image, **config.model_dump(), device=predictor.args.device,
            rect=False, verbose=False, save=False,
        )
        return detections(result.boxes.data.tolist(), image.shape[1], image.shape[0])
    finally:
        predictor.results = predictor.batch = predictor.dataset = None


class Job:
    def __init__(self, folder: Path, video: Video, timestamps, request: Start, device):
        self.id = str(request.id)
        self.video = video
        self.timestamps = timestamps
        self.media = folder / "preview.mp4"
        self.folder = folder / self.id
        self.frames = self.folder / "frames.jsonl"
        self.config = Settings(conf=request.conf, iou=request.iou)
        self.device = device
        self.created_at = datetime.now(timezone.utc)
        self.model = CONFIG["model"]
        self.total = video.frames
        self.processed = 0
        self.phase = "queued"
        self.stop = Event()
        self.error = self.stats = None
        self.offsets = []
        self.markers = []
        self.started = monotonic()
        self.finished = None
        self.exporting = False
        self.readers = 0
        self.touched = self.started

    @property
    def status(self):
        if self.stop.is_set() and self.phase not in TERMINAL:
            return "cancelling"
        return self.phase

    def snapshot(self):
        return dict(
            id=self.id, video=self.video.model_dump(), status=self.status,
            config=self.config.model_dump(), created_at=self.created_at.isoformat(),
            model=self.model, device=self.device, total=self.total, processed=self.processed,
            elapsed=(self.finished or monotonic()) - self.started,
            error=self.error, stats=self.stats.model_dump() if self.stats else None,
        )

    def read(self, start, limit):
        if start >= len(self.offsets):
            return b"[]"
        # Rows were validated at finalization. Avoid parsing and reserializing
        # dense pages on the event loop during playback.
        with self.frames.open("rb") as file:
            file.seek(self.offsets[start])
            return b"[" + b",".join(islice(file, limit)) + b"]"

    def infer(self, model, image):
        self.phase = "processing"
        return predict(model, image, self.config, self.stop)

    def process(self, state):
        if self.stop.is_set():
            return
        self.folder.mkdir()
        stats = Stats()
        confidence = 0.0
        # Analyze original pixels, never the transcoded preview.
        with read_source(self.media.parent / "source") as source, self.frames.open("wb") as file:
            for index, frame in enumerate(source.decode(video=0)):
                if self.stop.is_set():
                    return
                if index == 0:
                    origin = frame.pts * frame.time_base
                timestamp = self.timestamps[index]
                if abs(frame.pts * frame.time_base - origin - timestamp) > .00001:
                    raise ValueError("Source and preview PTS differ")
                future = state.worker.submit(self.infer, state.service.model, oriented(frame))
                items = future.result()
                if self.stop.is_set():
                    return
                if items:
                    self.markers.append(index)
                    stats.frames_with_detections += 1
                    stats.total_detections += len(items)
                    confidence += sum(item.confidence for item in items)
                    for label in {item.class_id for item in items}:
                        stats.class_frames[label] += 1
                for item in items:
                    item.id = f"F{index + 1}-{item.id}"
                self.offsets.append(file.tell())
                record = dict(index=index, timestamp=timestamp,
                              detections=[item.model_dump() for item in items])
                file.write(json.dumps(record, separators=(",", ":"), allow_nan=False).encode() + b"\n")
                if file.tell() > 512 * 1024**2:
                    raise ValueError("Metadata limit exceeded")
                self.processed += 1
        self.phase = "finalizing"
        if self.processed != self.total:
            raise ValueError("Incomplete video")
        with self.frames.open("rb") as file:
            for index, offset in enumerate(self.offsets):
                if self.stop.is_set():
                    return
                if file.tell() != offset or json.loads(file.readline())["index"] != index:
                    raise ValueError("Incomplete frame metadata")
        if stats.total_detections:
            stats.average_confidence = confidence / stats.total_detections
        return stats

    async def run(self, state):
        stats = None
        try:
            stats = await asyncio.to_thread(self.process, state)
        except Exception:
            log.exception("Video analysis failed for %s", self.id)
        # No await between observing cancellation and publishing completion.
        if stats is not None and not self.stop.is_set():
            self.stats = stats
            self.phase = "completed"
        else:
            await asyncio.to_thread(shutil.rmtree, self.folder, ignore_errors=True)
            self.markers.clear()
            self.offsets.clear()
            self.phase = "cancelled" if self.stop.is_set() else "failed"
            if self.phase == "failed":
                self.error = "Could not process all frames. Check the clip, disk space and model, then retry."
        self.finished = monotonic()


class Videos:
    def __init__(self):
        self.temp = TemporaryDirectory(prefix="roadvision-", ignore_cleanup_errors=True)
        self.root = Path(self.temp.name)
        self.sources: dict[str, tuple[Video, list[float]]] = {}
        self.touched = {}
        self.streaming = {}
        self.retired = set()
        self.uploads: dict[str, Event] = {}
        self.jobs: dict[str, Job] = {}
        self.task = None
        self.reaper = asyncio.create_task(self.expire())

    def source(self, key):
        if key not in self.sources:
            raise HTTPException(404, "This video has expired. Please upload it again.")
        self.touched[key] = monotonic()
        return self.sources[key]

    def get(self, key):
        if key not in self.jobs:
            raise HTTPException(404, "This job is no longer available.")
        job = self.jobs[key]
        job.touched = self.touched[job.video.id] = monotonic()
        return job

    def completed(self, key):
        job = self.get(key)
        if job.status != "completed":
            raise HTTPException(409, "Wait for analysis to finish.")
        return job

    def usage(self):
        total = 0
        for path in self.root.rglob("*"):
            try:
                total += path.stat().st_size
            except FileNotFoundError:
                pass  # A download finished and its temporary file was removed.
        return total

    async def reserve(self, protected=None):
        """Expire least recently used, inactive clips without touching a rerun's source."""
        while (not protected and len(self.sources) >= 16) or await asyncio.to_thread(self.usage) >= SESSION_BYTES:
            for key in sorted(self.sources, key=self.touched.get):
                if key == protected:
                    continue
                try:
                    await self.remove(key)
                    break
                except HTTPException:
                    continue
            else:
                raise HTTPException(507, "Session is full. Delete saved results in History and retry.")

    def start(self, state, request):
        key, source = str(request.id), str(request.video_id)
        if key in self.retired:
            raise HTTPException(410, "This job is no longer available.")
        if key in self.jobs:
            job = self.get(key)
            if (job.video.id, job.config.conf, job.config.iou) != (source, request.conf, request.iou):
                raise HTTPException(409, "Job ID is already in use.")
            return job
        video, times = self.source(source)
        if self.task and not self.task.done():
            raise HTTPException(409, "Another video analysis is running.")
        if state.service.status.state != "ready":
            raise HTTPException(503, "Model unavailable. Check model status and retry.")
        if len(self.jobs) >= 64:
            removable = [j for j in self.jobs.values() if j.phase in ("failed", "cancelled")]
            if not removable:
                raise HTTPException(507, "Session is full. Delete saved videos in History and retry.")
            oldest = min(removable, key=lambda j: j.touched)
            del self.jobs[oldest.id]
            self.retired.add(oldest.id)
            shutil.rmtree(oldest.folder, ignore_errors=True)
        job = self.jobs[key] = Job(self.root / source, video, times, request, state.service.status.device)
        self.task = asyncio.create_task(job.run(state))
        return job

    async def remove(self, key):
        if key in self.uploads:
            self.uploads[key].set()
            return
        if key not in self.sources:
            return
        if self.streaming.get(key) or any(
            j.video.id == key and j.status not in ("failed", "cancelled")
            for j in self.jobs.values()
        ):
            raise HTTPException(409, "This video is in use or referenced by History.")
        await asyncio.to_thread(shutil.rmtree, self.detach(key), ignore_errors=True)

    def detach(self, key):
        for job in list(self.jobs.values()):
            if job.video.id == key:
                self.retired.add(job.id)
                del self.jobs[job.id]
        del self.sources[key], self.touched[key]
        return self.root / key

    async def expire(self):
        while True:
            await asyncio.sleep(60)
            for key in list(self.touched):
                if monotonic() - self.touched.get(key, 0) > EXPIRY:
                    try:
                        await self.remove(key)
                    except HTTPException:
                        pass  # Active processing/export holds the source.

    async def close(self):
        self.reaper.cancel()
        await asyncio.gather(self.reaper, return_exceptions=True)
        for stop in self.uploads.values():
            stop.set()
        for job in self.jobs.values():
            if job.status not in TERMINAL:
                job.stop.set()
        if self.task:
            await self.task
        await asyncio.to_thread(self.temp.cleanup)
