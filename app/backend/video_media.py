"""Validate local media and build a normalized, seekable preview with the source PTS."""
import os
from fractions import Fraction
from pathlib import Path
from threading import Event

import av
import numpy as np
from fastapi import HTTPException
from pydantic import BaseModel

MAX_BYTES = int(os.getenv("RV_VIDEO_MIB", "500")) * 1024**2
MAX_SECONDS = int(os.getenv("RV_VIDEO_SECONDS", "600"))
MAX_PIXELS = int(os.getenv("RV_VIDEO_PIXELS", str(3840 * 2160)))
MAX_FRAMES = int(os.getenv("RV_VIDEO_FRAMES", "36000"))
CLOCK = Fraction(1, 90000)


class Video(BaseModel):
    id: str
    name: str
    size: int
    width: int
    height: int
    codec: str
    duration: float
    fps: float
    frames: int
    audio: bool
    audio_warning: str | None = None


def read_source(path):
    # Only local ISO BMFF / WebM inputs. Never follow a playlist or external URL.
    with path.open("rb") as file:
        header = file.read(4096)
    if header.startswith(b"\x1aE\xdf\xa3") and b"webm" in header:
        fmt = "matroska"
    elif header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free"):
        fmt = "mov"
    else:
        raise HTTPException(422, "Choose a readable MP4, MOV or WebM video.")
    return av.open(path, format=fmt, options={"protocol_whitelist": "file"})


def oriented(frame):
    if frame.rotation % 90 or frame.is_corrupt:
        raise HTTPException(422, "Unsupported rotation or corrupt frame.")
    if frame.width * frame.height > MAX_PIXELS:
        raise HTTPException(422, "Decoded frame exceeds the resolution limit.")
    data = frame.to_ndarray(format="bgr24")
    return np.ascontiguousarray(np.rot90(data, frame.rotation // 90))


def inspect_source(path):
    with read_source(path) as source:
        if len(source.streams.video) != 1:
            raise HTTPException(422, "Choose a file with one video stream.")
        stream = source.streams.video[0]
        if stream.cctx is None or not stream.cctx.codec or stream.cctx.name not in {
            "h264", "hevc", "av1", "libdav1d", "vp8", "vp9", "mpeg4", "mjpeg", "prores"
        }:
            raise HTTPException(422, "Unsupported video codec. Try H.264 MP4.")
        if min(stream.cctx.width, stream.cctx.height) < 16 or stream.cctx.width * stream.cctx.height > MAX_PIXELS:
            raise HTTPException(422, f"Use at least 16 px per side and up to {MAX_PIXELS} pixels.")
        if source.duration and source.duration / av.time_base > MAX_SECONDS + .01:
            raise HTTPException(422, f"Choose a video up to {MAX_SECONDS} seconds long.")
        first = next(source.decode(stream), None)
        if first is None or first.pts is None:
            raise HTTPException(422, "No decodable video frames with timestamps.")
        if stream.sample_aspect_ratio not in (None, 0, 1):
            raise HTTPException(422, "Convert anamorphic video to square pixels before upload.")
        shape = oriented(first).shape
        rate = stream.average_rate or stream.guessed_rate
        if not rate or not 0 < rate <= 240:
            raise HTTPException(422, "Invalid or unsupported video frame rate.")
        rate = Fraction(rate.numerator, rate.denominator)
        return shape, stream.cctx.name, rate, first.pts * first.time_base, bool(source.streams.audio)


def transcode(path, output, cancel, shape, rate, origin, audio):
    times = []
    height, width, _ = shape
    with read_source(path) as source, av.open(output, "w") as target:
        video = source.streams.video[0]
        streams = [video]
        encoder = target.add_stream("libx264", rate=rate.limit_denominator(10000))
        encoder.cctx.width, encoder.cctx.height = width + width % 2, height + height % 2
        encoder.cctx.pix_fmt = "yuv420p"
        encoder.time_base = encoder.cctx.time_base = CLOCK
        encoder.cctx.options = {"preset": "veryfast", "crf": "17", "bf": "0", "g": "48"}
        if audio:
            streams.append(source.streams.audio[0])
            sound = target.add_stream("aac", rate=48000)
            sound.cctx.layout = "stereo"
            resampler = av.AudioResampler(format="fltp", layout="stereo", rate=48000)

        for packet in source.demux(*streams):
            if cancel.is_set():
                raise HTTPException(409, "Upload cancelled.")
            for frame in packet.decode():
                if frame.pts is None:
                    raise HTTPException(422, "Missing presentation timestamps.")
                time = frame.pts * frame.time_base - origin
                if time > MAX_SECONDS:
                    raise HTTPException(422, f"Choose a video up to {MAX_SECONDS} seconds long.")
                if isinstance(frame, av.AudioFrame):
                    frame.pts = round(time / frame.time_base)
                    for sample in resampler.resample(frame):
                        target.mux(sound.encode(sample))
                    continue

                if len(times) >= MAX_FRAMES:
                    raise HTTPException(422, f"Choose a video with at most {MAX_FRAMES} frames.")
                tick = round(time / CLOCK)
                if times and tick <= times[-1]:
                    raise HTTPException(422, "Frame timestamps must increase.")
                times.append(tick)
                if (not frame.rotation and not frame.is_corrupt and
                        (frame.width, frame.height) == (width, height) and not (width % 2 or height % 2)):
                    picture = frame.reformat(format="yuv420p")
                else:
                    data = oriented(frame)
                    if data.shape != shape:
                        raise HTTPException(422, "Video resolution changes during playback.")
                    if width % 2 or height % 2:
                        data = np.pad(data, ((0, height % 2), (0, width % 2), (0, 0)), "edge")
                    picture = av.VideoFrame.from_ndarray(data, format="bgr24")
                last_duration = frame.duration * frame.time_base if frame.duration else 1 / rate
                picture.time_base = CLOCK
                picture.pts = tick
                picture.pict_type = 0
                target.mux(encoder.encode(picture))
                if len(times) % 100 == 0 and output.exists() and output.stat().st_size > MAX_BYTES * 3:
                    raise HTTPException(413, "Preview file too large. Choose a shorter clip.")

        if not times or (video.frames and len(times) != video.frames):
            raise HTTPException(422, "Incomplete video. Check the file and try again.")
        duration = times[-1] * CLOCK + last_duration
        if not 0 < duration <= MAX_SECONDS + .01:
            raise HTTPException(422, f"Choose a video up to {MAX_SECONDS} seconds long.")
        packets = encoder.encode(None)
        if packets:
            packets[-1].duration = max(1, round(last_duration / CLOCK))
        target.mux(packets)
        if audio:
            for sample in resampler.resample(None):
                target.mux(sound.encode(sample))
            target.mux(sound.encode(None))

    with av.open(output) as check:
        stream = check.streams.video[0]
        first = next(check.decode(stream), None)
        if stream.frames != len(times) or first is None:
            raise HTTPException(422, "Could not validate the preview.")
        thumb = first.to_image()
        thumb.thumbnail((320, 320))
        thumb.save(output.parent / "thumb.jpg", quality=86)
        if audio and not check.streams.audio:
            raise ValueError("No compatible audio packets")
    return [float(tick * CLOCK) for tick in times], float(duration)


def prepare(folder: Path, name: str, cancel: Event):
    path, output = folder / "source", folder / "preview.mp4"
    shape, codec, rate, origin, audio = inspect_source(path)
    warning = None
    try:
        times, duration = transcode(path, output, cancel, shape, rate, origin, audio)
    except (av.FFmpegError, ValueError):
        if not audio or cancel.is_set():
            raise
        audio = False
        warning = "Unsupported audio. Preview and export will be silent."
        times, duration = transcode(path, output, cancel, shape, rate, origin, False)
    return Video(
        id=folder.name, name=name, width=shape[1], height=shape[0], duration=duration,
        size=path.stat().st_size, fps=len(times) / duration, frames=len(times),
        audio=audio, audio_warning=warning, codec=codec,
    ), times
