import asyncio
import json
import shutil
from pathlib import PureWindowsPath
from threading import Event
from time import monotonic
from uuid import UUID, uuid4

import av
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from video import TERMINAL, Start
from video_media import MAX_BYTES, Video, prepare

router = APIRouter(prefix="/api/video")


async def receive(request, folder, stop):
    async def limited():
        remaining = MAX_BYTES + 65536
        async for chunk in request.stream():
            if stop.is_set():
                raise HTTPException(409, "Upload cancelled.")
            remaining -= len(chunk)
            if remaining < 0:
                raise HTTPException(413, f"Upload up to {MAX_BYTES // 1024**2} MiB.")
            yield chunk

    parser = MultiPartParser(request.headers, limited(), max_files=1, max_fields=0)
    try:
        form = await parser.parse()
    except MultiPartException as exc:
        raise HTTPException(400, "Choose a single video file.") from exc
    try:
        file = form.get("file")
        if not isinstance(file, UploadFile) or not file.filename:
            raise HTTPException(400, "Choose a single video file.")
        if not file.size or file.size > MAX_BYTES:
            raise HTTPException(413, f"Upload a non-empty video up to {MAX_BYTES // 1024**2} MiB.")
        name = PureWindowsPath(file.filename)
        if name.suffix.lower() not in {".mov", ".webm", ".mp4"}:
            raise HTTPException(415, "Choose an MP4, MOV or WebM video.")
        with (folder / "source").open("wb") as output:
            await asyncio.to_thread(shutil.copyfileobj, file.file, output, 1024**2)
        return name.name
    finally:
        await form.close()


@router.post("/upload")
async def upload(request: Request, id: UUID | None = None) -> Video:
    store = request.app.state.videos
    key = str(id or uuid4())
    folder = store.root / key
    if store.uploads or folder.exists():
        raise HTTPException(409, "Another upload is active or the upload ID is already in use.")
    folder.mkdir()
    stop = store.uploads[key] = Event()
    try:
        name = await receive(request, folder, stop)
        source = await asyncio.to_thread(prepare, folder, name, stop)
        if stop.is_set() or await request.is_disconnected():
            raise HTTPException(409, "Upload cancelled.")
        await store.reserve()
        if stop.is_set():
            raise HTTPException(409, "Upload cancelled.")
        store.sources[key] = source
        store.touched[key] = monotonic()
        return source[0]
    except (av.FFmpegError, ValueError, OverflowError, EOFError) as exc:
        raise HTTPException(422, "Cannot decode video. Try a valid H.264 MP4 file.") from exc
    except OSError as exc:
        raise HTTPException(507, "Check available temporary disk space.") from exc
    finally:
        if key not in store.sources:
            await asyncio.to_thread(shutil.rmtree, folder, ignore_errors=True)
        del store.uploads[key]


@router.post("/jobs")
async def analyze(request: Request, body: Start):
    store = request.app.state.videos
    if str(body.id) not in store.jobs:
        store.source(str(body.video_id))
        await store.reserve(str(body.video_id))
    if str(body.id) in request.app.state.history.images:
        raise HTTPException(409, "Analysis ID is already in use.")
    return store.start(request.app.state, body).snapshot()


@router.get("/jobs/{key}")
async def status(request: Request, key: str):
    return request.app.state.videos.get(key).snapshot()


@router.post("/jobs/{key}/cancel")
async def cancel(request: Request, key: str):
    job = request.app.state.videos.get(key)
    if job.status not in TERMINAL:
        job.stop.set()
    return job.snapshot()


@router.get("/jobs/{key}/events")
async def events(request: Request, key: str):
    job = request.app.state.videos.get(key)

    async def messages():
        while True:
            data = job.snapshot()
            yield "data: " + json.dumps(data) + "\n\n"
            if data["status"] in TERMINAL:
                return
            await asyncio.sleep(.2)

    return StreamingResponse(messages(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/jobs/{key}/frames")
async def frames(request: Request, key: str, start: int = Query(0, ge=0),
                 limit: int = Query(120, ge=1, le=300)):
    job = request.app.state.videos.completed(key)
    job.readers += 1
    try:
        return Response(await asyncio.to_thread(job.read, start, limit), media_type="application/json")
    except FileNotFoundError as exc:
        raise HTTPException(410, "Frame metadata is unavailable.") from exc
    finally:
        job.readers -= 1


@router.get("/jobs/{key}/timeline")
async def timeline(request: Request, key: str):
    job = request.app.state.videos.completed(key)
    return dict(timestamps=job.timestamps, markers=job.markers)


@router.get("/{key}/timeline")
async def preview_times(request: Request, key: str):
    return dict(timestamps=request.app.state.videos.source(key)[1], markers=[])


@router.get("/{key}/media")
async def media(request: Request, key: str):
    store = request.app.state.videos
    store.source(key)
    path = store.root / key / "preview.mp4"
    if not path.is_file():
        raise HTTPException(410, "Video file unavailable.")
    store.streaming[key] = store.streaming.get(key, 0) + 1

    class Media(FileResponse):
        async def __call__(self, scope, receive, send):
            try:
                await super().__call__(scope, receive, send)
            finally:
                store.streaming[key] -= 1
                if not store.streaming[key]:
                    del store.streaming[key]

    return Media(path, media_type="video/mp4")


@router.get("/{key}")
async def metadata(request: Request, key: str) -> Video:
    return request.app.state.videos.source(key)[0]


@router.delete("/{key}")
async def remove(request: Request, key: str):
    await request.app.state.videos.remove(key)
    return Response(status_code=204)
