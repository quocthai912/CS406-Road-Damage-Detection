"""Server-session history. Completed jobs own their metadata; source clips may be shared."""
import asyncio
import hashlib
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from PIL import ImageOps
from PIL.Image import open as open_image

from analysis import Analysis
from video import SESSION_BYTES, TERMINAL

router = APIRouter(prefix="/api/history")


@dataclass
class SavedImage:
    result: Analysis
    folder: Path
    mime: str
    size: int

    @property
    def id(self):
        return self.result.id


def save_image(root, result, file):
    folder = root / "images" / result.id
    folder.mkdir(parents=True)
    try:
        path = folder / "source"
        file.seek(0)
        with path.open("wb") as output:
            shutil.copyfileobj(file, output)
        with open_image(path) as image:
            mime = image.get_format_mimetype()
            image.thumbnail((320, 320))
            ImageOps.exif_transpose(image, in_place=True)
            image.convert("RGB").save(folder / "thumb.jpg", quality=86)
        return SavedImage(result, folder, mime, path.stat().st_size)
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise


class History:
    def __init__(self, videos):
        self.videos = videos
        self.images = {}
        self.readers = set()

    async def add_image(self, result, file):
        if len(self.images) >= 1000:
            raise HTTPException(507, "History is full. Delete some results and retry.")
        try:
            item = await asyncio.to_thread(save_image, self.videos.root, result, file)
        except OSError as exc:
            raise HTTPException(507, "Unable to save the image. Check temporary storage.") from exc
        try:
            if await asyncio.to_thread(self.videos.usage) > SESSION_BYTES or len(self.images) >= 1000:
                raise HTTPException(507, "Session storage is full. Delete some results and retry.")
            self.images[item.id] = item
        finally:
            if item.id not in self.images:
                await asyncio.to_thread(shutil.rmtree, item.folder, ignore_errors=True)

    def records(self):
        return {**self.images, **{k: j for k, j in self.videos.jobs.items() if j.status == "completed"}}

    def get(self, key):
        if key in self.images:
            return self.images[key]
        return self.videos.completed(key)

    async def delete(self, records):
        store = self.videos
        videos = [r for r in records.values() if not isinstance(r, SavedImage)]
        if any(key in records for key, _ in self.readers) or any(j.exporting or j.readers for j in videos):
            raise HTTPException(409, "A file is in use. Wait for the download or playback request to finish and retry.")
        sources = {j.video.id for j in videos}
        # Remove a source only after its final result and only if no rerun needs it.
        for key, job in store.jobs.items():
            if key not in records and (job.phase == "completed" or job.status not in TERMINAL):
                sources.discard(job.video.id)
        if any(store.streaming.get(key) for key in sources):
            raise HTTPException(409, "Video is being read. Close playback and retry.")
        # Preflight and detach the complete set on the event loop before any await.
        paths = []
        for key, item in records.items():
            if isinstance(item, SavedImage):
                del self.images[key]
            else:
                store.retired.add(key)
                del store.jobs[key]
            paths.append(item.folder)
        for key in sources:
            paths.append(store.detach(key))
        await asyncio.to_thread(cleanup, paths)


def cleanup(paths):
    for path in paths:
        shutil.rmtree(path, ignore_errors=True)


def revision(records):
    return hashlib.sha256(",".join(sorted(records)).encode()).hexdigest()


def summary(item):
    if isinstance(item, SavedImage):
        result = item.result
        return dict(id=item.id, kind="image", name=result.image.name, width=result.image.width,
                    height=result.image.height, created_at=result.created_at,
                    count=len(result.detections), classes=sorted({d.class_id for d in result.detections}))
    video, stats = item.video, item.stats
    return dict(id=item.id, kind="video", name=video.name, width=video.width, height=video.height,
                created_at=item.created_at, duration=video.duration, frames=item.processed,
                hits=stats.frames_with_detections, count=stats.total_detections,
                classes=[i for i, n in enumerate(stats.class_frames) if n])


@router.get("")
async def listing(request: Request, q: str = "", kind: Literal["all", "image", "video"] = "all",
                  sort: Literal["newest", "oldest", "name"] = "newest", page: int = Query(1, ge=1)):
    history = request.app.state.history
    records = history.records()
    rows = [summary(item) for item in records.values()]
    term = q.strip().casefold()
    rows = [r for r in rows if (kind == "all" or r["kind"] == kind) and term in r["name"].casefold()]
    rows.sort(key=lambda r: (r["created_at"], r["id"]), reverse=sort != "oldest")
    if sort == "name":
        rows.sort(key=lambda r: r["name"].casefold())
    page = min(page, max(1, (len(rows)+4)//5))
    return dict(total=len(records), images=len(history.images), matched=len(rows), page=page,
                revision=revision(records), items=rows[(page-1)*5:page*5])


@router.get("/{key}")
async def detail(request: Request, key: str):
    item = request.app.state.history.get(key)
    if isinstance(item, SavedImage):
        return dict(kind="image", result=item.result, size=item.size, mime=item.mime,
                    available=(item.folder / "source").is_file())
    return dict(kind="video", result=item.snapshot(), available=item.media.is_file(),
                metadata=item.frames.is_file())


@router.get("/{key}/thumbnail")
async def thumbnail(request: Request, key: str):
    item = request.app.state.history.get(key)
    folder = item.folder if isinstance(item, SavedImage) else item.media.parent
    try:
        data = await asyncio.to_thread((folder / "thumb.jpg").read_bytes)
    except FileNotFoundError as exc:
        raise HTTPException(404, "Thumbnail unavailable.") from exc
    return Response(data, media_type="image/jpeg")


@router.get("/{key}/image")
async def image(request: Request, key: str):
    history = request.app.state.history
    item = history.images.get(key)
    if not item:
        raise HTTPException(404, "Saved image unavailable.")
    token = (key, object())
    history.readers.add(token)
    try:
        data = await asyncio.to_thread((item.folder / "source").read_bytes)
        return Response(data, media_type=item.mime)
    except FileNotFoundError as exc:
        raise HTTPException(404, "Saved image unavailable.") from exc
    finally:
        history.readers.remove(token)


@router.delete("/{key}", status_code=204)
async def remove(request: Request, key: str):
    history = request.app.state.history
    await history.delete({key: history.get(key)})
    return Response(status_code=204)


@router.delete("", status_code=204)
async def clear(request: Request, revision_id: str):
    history = request.app.state.history
    records = history.records()
    if revision(records) != revision_id:
        raise HTTPException(409, "History has changed. Review the latest totals before clearing.")
    await history.delete(records)
    return Response(status_code=204)
