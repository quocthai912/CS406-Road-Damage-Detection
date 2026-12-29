"""Exports operate only on immutable, completed analyses and their normalized media."""

import asyncio
import csv
import json
from io import BytesIO
from pathlib import Path
from threading import Event
from typing import Literal
from uuid import UUID

import av
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse
from PIL import Image, ImageDraw, ImageFont

from runtime import ROOT, log
from video import Job

export_router = APIRouter(prefix="/api/video/jobs")
COLORS = ("#3B82F6", "#8B5CF6", "#F97316", "#EAB308", "#EF4444")
FONT = ROOT.parent / "frontend/public/fonts/inter/Inter_700Bold.ttf"
_active: dict[tuple[str, UUID], Event] = {}


def annotate(frame: av.VideoFrame, detections: list[dict], font) -> Image.Image:
    image = frame.to_image()
    draw = ImageDraw.Draw(image)
    size = font.size
    stroke = max(1, round(size / 6))
    height = round(1.65 * size)
    placed = []
    for item in detections:
        x, y, x2, y2 = map(round, item["box"])
        color = COLORS[item["class_id"]]
        draw.rectangle((x, y, x2, y2), outline=color, width=stroke)
        label = f"{item['class_name'].capitalize()}  {item['confidence']:.1%}"
        width = round(font.getlength(label) + size * 1.2)
        left = max(0, min(image.width - width, x))
        candidates = [max(0, min(image.height - height, t))
                      for t in (y - height, y + stroke, y2, y2 - height - stroke)]
        top = next((t for t in candidates if all(
            left + width <= a or left >= b or abs(t - c) >= height
            for a, b, c in placed)), candidates[0])
        placed.append((left, left + width, top))
        draw.rectangle((left, top, left + width, top + height), fill="#051637")
        draw.rectangle((left, top, left + stroke, top + height), fill=color)
        draw.text((left + size * .6, top + height / 2), label, font=font, anchor="lm", fill="white")
    return image


def label_font(width, height):
    return ImageFont.truetype(str(FONT), max(1, min(width // 16, height // 4, max(13, width // 63))))


def check(stop: Event):
    if stop.is_set():
        raise InterruptedError("Export cancelled")


def write_csv(job: Job, path: Path, stop: Event):
    with job.frames.open(encoding="utf-8") as data, path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["frame_number", "timestamp", "detection_id", "class_id",
                         "class_name", "confidence", "x1", "y1", "x2", "y2"])
        for line in data:
            check(stop)
            row = json.loads(line)
            for d in row["detections"]:
                writer.writerow([row["index"] + 1, row["timestamp"], d["id"],
                                 d["class_id"], d["class_name"], d["confidence"], *d["box"]])


def write_mp4(job: Job, path: Path, stop: Event):
    with (av.open(str(job.media)) as src, av.open(str(path), "w") as dst,
          job.frames.open(encoding="utf-8") as data):
        video = src.streams.video[0]
        target = dst.add_stream("libx264", rate=video.average_rate or video.guessed_rate,
                                options={"preset": "veryfast", "crf": "18", "tune": "zerolatency"})
        width, height = video.cctx.width, video.cctx.height
        size = (width + width % 2, height + height % 2)
        target.cctx.width, target.cctx.height = size
        target.cctx.pix_fmt = "yuv420p"
        target.time_base = target.codec_context.time_base = video.time_base
        font = label_font(width, height)
        audio = src.streams.audio[0] if src.streams.audio else None
        track = dst.add_stream_from_template(audio) if audio else None
        count = 0
        # Preserve PTS, including irregular spacing. AAC already normalized at upload.
        for packet in src.demux([video, audio] if audio else [video]):
            check(stop)
            if packet.stream == audio:
                if packet.dts is not None:
                    packet.stream = track
                    dst.mux(packet)
                continue
            for frame in packet.decode():
                check(stop)
                row = json.loads(data.readline())
                if row["index"] != count or abs(row["timestamp"] - frame.time) > .002:
                    raise ValueError("Frame metadata does not match the playback video")
                count += 1
                if row["detections"] or (width, height) != size:
                    image = annotate(frame, row["detections"], font)
                    if image.size != size:
                        padded = Image.new("RGB", size)
                        padded.paste(image)
                        image = padded
                    result = av.VideoFrame.from_image(image)
                    result.pts, result.time_base = frame.pts, frame.time_base
                else:
                    result = frame
                for encoded in target.encode(result):
                    encoded.duration = frame.duration
                    dst.mux(encoded)
            if count and count % 30 == 0 and path.exists() and path.stat().st_size > 2 * 1024**3:
                raise ValueError("Export exceeds 2 GiB")
        dst.mux(target.encode())
        if count != job.processed or data.readline():
            raise ValueError("Incomplete video")
    with av.open(str(path)) as exported:
        stream = exported.streams.video[0]
        if stream.frames != count or bool(exported.streams.audio) != bool(audio):
            raise ValueError("Invalid MP4")
        if next(exported.decode(video=0), None) is None:
            raise ValueError("No playable video")


def report_image(job: Job, stop: Event):
    # Select one representative frame without accumulating the full detection history.
    with job.frames.open(encoding="utf-8") as data:
        example = None
        for line in data:
            check(stop)
            row = json.loads(line)
            if example is None or len(row["detections"]) > len(example["detections"]):
                example = row
    if example is None:
        raise ValueError("No frames")
    with av.open(str(job.media)) as src:
        stream = src.streams.video[0]
        src.seek(int(example["timestamp"] / stream.time_base), stream=stream)
        for frame in src.decode(video=0):
            check(stop)
            if abs(frame.time - example["timestamp"]) < .001:
                image = annotate(frame, example["detections"], label_font(frame.width, frame.height))
                image.thumbnail((1500, 800))
                buf = BytesIO()
                image.save(buf, format="JPEG", quality=92)
                return Response(buf.getvalue(), media_type="image/jpeg",
                                headers={"X-Frame": str(example["index"] + 1)})
    raise ValueError("Cannot seek to representative frame")


@export_router.delete("/{job_id}/export/{token}")
async def cancel_export(job_id: str, token: UUID):
    stop = _active.get((job_id, token))
    if stop:
        stop.set()
    return Response(status_code=204)


@export_router.post("/{job_id}/export/{kind}")
async def export(request: Request, job_id: str, kind: Literal["mp4", "csv", "example"], token: UUID):
    job = request.app.state.videos.completed(job_id)
    if job.exporting:
        raise HTTPException(409, "Another export is still running.")
    job.exporting = True
    stop = _active[job_id, token] = Event()
    path = job.folder / f"{token}.{kind}"

    def release():
        _active.pop((job_id, token), None)
        job.exporting = False
        path.unlink(missing_ok=True)

    class Download(FileResponse):
        async def __call__(self, scope, receive, send):
            try:
                await super().__call__(scope, receive, send)
            finally:
                release()

    async def watch_connection():
        while not stop.is_set():
            await asyncio.sleep(.5)
            if await request.is_disconnected():
                stop.set()

    monitor = asyncio.create_task(watch_connection())
    sending = False
    try:
        if kind == "example":
            return await asyncio.to_thread(report_image, job, stop)
        await asyncio.to_thread(write_mp4 if kind == "mp4" else write_csv, job, path, stop)
        check(stop)
        response = Download(path, media_type="video/mp4" if kind == "mp4" else "text/csv",
                            filename=f"RoadVision-{job.id}.{kind}")
        sending = True
        return response
    except InterruptedError as exc:
        raise HTTPException(409, "Export cancelled.") from exc
    except Exception as exc:
        log.exception("Could not generate %s export", kind)
        raise HTTPException(500, "Could not prepare the export.") from exc
    finally:
        monitor.cancel()
        if not sending:
            release()
