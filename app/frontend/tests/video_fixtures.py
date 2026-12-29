"""Generate local fixtures for video.spec.ts from the existing smoke test image."""
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from PIL import Image

APP = Path(__file__).resolve().parents[2]
OUTPUT = APP / "screenshots" / "b053"
OUTPUT.mkdir(parents=True, exist_ok=True)


def make(name, frames, *, blank=False, rotate=False, portrait=False, audio=False, vfr=False):
    size = (360, 640) if portrait else (960, 540)
    with Image.open(APP / "backend/road.png") as image:
        road = image.convert("RGB").resize(size)
    grey = Image.new("RGB", size, "#999999")
    with av.open(str(OUTPUT / name), "w") as out:
        stream = out.add_stream("libvpx-vp9" if name.endswith("webm") else "libx264", rate=12)
        stream.cctx.width, stream.cctx.height = size
        stream.cctx.pix_fmt = "yuv420p"
        stream.codec_context.time_base = Fraction(1, 120)
        if rotate:
            stream.set_display_rotation(90)
        if audio:
            sound = out.add_stream("aac", rate=48000)
            sound.cctx.layout = "mono"
        pts = 0
        for i in range(frames):
            frame = av.VideoFrame.from_image(grey if blank or i % 36 >= 24 else road)
            frame.pts = pts
            frame.time_base = Fraction(1, 120)
            pts += (5 if i % 2 else 15) if vfr else 10
            out.mux(stream.encode(frame))
            if audio:
                t = (np.arange(4000) + i * 4000) / 48000
                data = np.array([np.sin(2*np.pi*440*t)*0.02], dtype=np.float32)
                samples = av.AudioFrame.from_ndarray(data, format="fltp", layout="mono")
                samples.sample_rate = 48000
                samples.pts = i * 4000
                out.mux(sound.encode(samples))
        out.mux(stream.encode())
        if audio:
            out.mux(sound.encode())


if __name__ == "__main__":
    make("route.mp4", 72, audio=True)
    make("empty.webm", 12, blank=True)
    make("rotate.mov", 12, rotate=True)
    make("portrait.mp4", 12, portrait=True)
    make("variable.mp4", 36, vfr=True)
    make("long.mp4", 360)
