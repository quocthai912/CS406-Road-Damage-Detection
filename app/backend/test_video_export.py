"""Export contract tests. No model or user videos required."""
import csv
import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import av
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from video_export import export_router


class ExportTests(unittest.TestCase):
    def setUp(self):
        folder = Path(self.enterContext(TemporaryDirectory()))
        self.job = SimpleNamespace(
            id=str(uuid4()), folder=folder, exporting=False, processed=4,
            media=folder / "preview.mp4", frames=folder / "frames.jsonl",
        )
        self.url = f"/api/video/jobs/{self.job.id}/export/"
        self.params = {"token": str(uuid4())}
        app = FastAPI()
        app.state.videos = SimpleNamespace(completed=lambda key: self.job)
        app.include_router(export_router)
        self.client = self.enterContext(TestClient(app))
        self.times = [0, .05, .2, .3]
        with av.open(self.job.media, "w") as dst, self.job.frames.open("w") as data:
            stream = dst.add_stream("libx264", rate=10)
            stream.cctx.width, stream.cctx.height = 320, 180
            stream.codec_context.time_base = Fraction(1, 100)
            for index, timestamp in enumerate(self.times):
                frame = av.VideoFrame.from_image(Image.new("RGB", (320, 180)))
                frame.pts, frame.time_base = round(timestamp * 100), Fraction(1, 100)
                dst.mux(stream.encode(frame))
                items = [dict(id="F2-D001", class_id=4, class_name="Pothole",
                              confidence=.721, box=[50, 60, 170, 150])] if index == 1 else []
                print(json.dumps(dict(index=index, timestamp=timestamp, detections=items)), file=data)
            dst.mux(stream.encode())

    def export(self, kind):
        return self.client.post(self.url + kind, params=self.params).raise_for_status()

    def test_csv_and_representative_frame(self):
        rows = list(csv.DictReader(StringIO(self.export("csv").text)))
        self.assertEqual(rows, [dict(frame_number="2", timestamp="0.05", detection_id="F2-D001",
                                     class_id="4", class_name="Pothole", confidence="0.721",
                                     x1="50", y1="60", x2="170", y2="150")])
        example = self.export("example")
        self.assertEqual(example.headers["X-Frame"], "2")
        with Image.open(BytesIO(example.content)) as image:
            self.assertEqual(image.size, (320, 180))

    def test_vfr_annotations_and_cleanup(self):
        with av.open(BytesIO(self.export("mp4").content)) as src:
            self.assertEqual(src.streams.video[0].codec_context.name, "h264")
            frames = list(src.decode(video=0))
            self.assertEqual([frame.time for frame in frames], self.times)
            self.assertGreater(frames[1].to_image().getpixel((51, 90))[0], 100)
            self.assertLess(frames[2].to_image().getpixel((51, 90))[0], 20)
        self.assertFalse(self.job.exporting)
        self.assertEqual(set(self.job.folder.iterdir()), {self.job.media, self.job.frames})

    def test_cancel_duplicate_and_retry(self):
        started = Event()

        def slow_export(job, path, stop):
            path.write_bytes(b"partial")
            started.set()
            if stop.wait(3):
                raise InterruptedError()

        with patch("video_export.write_csv", slow_export), ThreadPoolExecutor(1) as pool:
            pending = pool.submit(self.client.post, self.url + "csv", params=self.params)
            self.assertTrue(started.wait(2))
            duplicate = self.client.post(self.url + "mp4", params=self.params)
            self.assertEqual(duplicate.status_code, 409)
            self.client.delete(self.url + self.params["token"]).raise_for_status()
            self.assertEqual(pending.result().status_code, 409)
        self.assertFalse(self.job.exporting)
        self.assertEqual(set(self.job.folder.iterdir()), {self.job.media, self.job.frames})
        self.export("csv")
