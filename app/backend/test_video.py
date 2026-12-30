"""Exercise real codecs and the job API with deterministic predictor responses."""
import json
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from io import BytesIO
from threading import Event
from unittest.mock import patch
from uuid import uuid4

import av
from fastapi.testclient import TestClient
from PIL import Image

from analysis import detections
from main import app
from runtime import Status
from video import Job, TERMINAL

URL = "/api/video"
JOBS = URL + "/jobs"


def clip():
    output = BytesIO()
    with av.open(output, "w", format="mp4") as dst:
        stream = dst.add_stream("libx264", rate=10)
        stream.codec_context.width, stream.codec_context.height = 96, 64
        stream.codec_context.time_base = Fraction(1, 100)
        stream.set_display_rotation(90)
        for tick in [0, 5, 20, 30]:
            frame = av.VideoFrame.from_image(Image.new("RGB", (96, 64)))
            frame.pts, frame.time_base = tick, Fraction(1, 100)
            dst.mux(stream.encode(frame))
        dst.mux(stream.encode())
    return output.getvalue()


class VideoTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch("main.load_model", return_value=(object(), Status(state="ready", device="CPU"))))
        self.predict = self.enterContext(patch("video.predict", return_value=[]))
        self.client = self.enterContext(TestClient(app))
        self.store = app.state.videos
        self.video = self.upload().raise_for_status().json()
        self.url = URL + "/" + self.video["id"]
        self.predict.assert_not_called()

    def upload(self, content=None, **kwargs):
        return self.client.post(URL + "/upload", files={"file": ("test.mp4", content or clip())}, **kwargs)

    def start(self, **options):
        self.body = dict(id=str(uuid4()), video_id=self.video["id"], **options)
        self.job = JOBS + "/" + self.body["id"]
        data = self.client.post(JOBS, json=self.body).raise_for_status().json()
        self.assertEqual(data["status"], "queued")
        return data

    def wait(self, status):
        for _ in range(300):
            data = self.client.get(self.job).raise_for_status().json()
            if data["status"] in TERMINAL:
                self.assertEqual(data["status"], status)
                return data
            time.sleep(.01)
        self.fail(f"Timed out waiting for {status}")

    def test_invalid_and_cancel_upload(self):
        for content in (b"not a movie", clip()[:80]):
            self.assertEqual(self.upload(content).status_code, 422)
        file = ("file", ("test.mp4", clip()))
        self.assertEqual(self.client.post(URL + "/upload", files=[file, file]).status_code, 400)
        started = Event()

        def slow_prepare(folder, name, stop):
            started.set()
            self.assertTrue(stop.wait(3))

        key = str(uuid4())
        with patch("video_api.prepare", slow_prepare), ThreadPoolExecutor(1) as pool:
            pending = pool.submit(self.upload, params={"id": key})
            self.assertTrue(started.wait(2))
            self.client.delete(URL + "/" + key).raise_for_status()
            self.assertEqual(pending.result().status_code, 409)
        self.assertFalse((self.store.root / key).exists())
        self.assertEqual(len(list(self.store.root.iterdir())), 1)

    def test_timing_statistics_and_idempotency(self):
        self.assertEqual((self.video["width"], self.video["height"]), (64, 96))
        preview = self.client.get(self.url + "/media", headers={"Range": "bytes=0-19"})
        self.assertEqual(preview.status_code, 206)
        timeline = self.client.get(self.url + "/timeline").json()
        self.assertEqual(timeline["timestamps"], [0, .05, .2, .3])
        with av.open(BytesIO(self.client.get(self.url + "/media").content)) as source:
            self.assertEqual([f.time for f in source.decode(video=0)], timeline["timestamps"])
        box = (0, 1, 50, 55)
        self.predict.side_effect = [detections([(*box, .6, 2), (*box, .8, 2), (*box, .7, 4)], 64, 96),
                                    [], [], detections([(*box, .9, 4)], 64, 96)]
        self.start()
        events = self.client.get(self.job + "/events").text.strip().split("\n\n")
        data = json.loads(events[-1].removeprefix("data: "))
        self.assertEqual(data["status"], "completed")
        self.assertEqual(data["processed"], 4)
        self.assertEqual(data["stats"], dict(frames_with_detections=2, total_detections=4,
                                            average_confidence=.75, class_frames=[0, 0, 1, 0, 2]))
        self.assertEqual(self.client.get(self.job + "/timeline").json()["markers"], [0, 3])
        row, = self.client.get(self.job + "/frames?start=3&limit=1").json()
        self.assertEqual(row["detections"][0]["id"], "F4-D001")
        self.assertEqual(self.client.post(self.job + "/cancel").json(), data)
        self.assertEqual(self.client.post(JOBS, json=self.body).json(), data)
        self.assertEqual(self.predict.call_count, 4)
        self.assertEqual(self.client.delete(self.url).status_code, 409)
        self.client.delete("/api/history/" + self.body["id"]).raise_for_status()
        self.assertEqual(self.client.get(self.job).status_code, 404)
        self.assertFalse(any(self.store.root.iterdir()))

    def test_cancellation_and_cleanup(self):
        for phase in ("queued", "processing", "finalizing"):
            entered, release = Event(), Event()

            def hold():
                entered.set()
                self.assertTrue(release.wait(3))

            def delay(job, state):
                result = original(job, state)
                if phase == "finalizing":
                    hold()
                return result

            def predict(*args):
                if phase == "processing" and self.predict.call_count == 2:
                    hold()
                return []

            self.predict.reset_mock()
            self.predict.side_effect = predict
            original = Job.process
            with patch.object(Job, "process", delay):
                if phase == "queued":
                    app.state.worker.submit(hold)
                try:
                    self.start()
                    self.assertTrue(entered.wait(2))
                    self.assertEqual(self.client.get(self.job).json()["status"], phase)
                    duplicate = {**self.body, "id": str(uuid4())}
                    self.assertEqual(self.client.post(JOBS, json=duplicate).status_code, 409)
                    self.assertEqual(self.client.delete(self.url).status_code, 409)
                    self.assertEqual(self.client.post(self.job + "/cancel").json()["status"], "cancelling")
                finally:
                    release.set()
                self.assertIsNone(self.wait("cancelled")["stats"])
                self.assertFalse(self.store.get(self.body["id"]).folder.exists())
                self.assertEqual(self.client.get(self.url).status_code, 200)

    def test_empty_then_failed_rerun_preserves_success(self):
        self.start()
        previous = self.job
        data = self.wait("completed")
        self.assertIsNone(data["stats"]["average_confidence"])
        self.predict.side_effect = RuntimeError("predictor failed")
        with self.assertLogs("uvicorn.error", level="ERROR"):
            self.start(conf=.9)
            self.assertTrue(self.wait("failed")["error"])
        self.assertFalse(self.store.get(self.body["id"]).folder.exists())
        self.assertEqual(self.client.get(previous).json(), data)
        self.assertEqual(self.client.get(self.job + "/frames").status_code, 409)

    def test_eviction_keeps_active_source(self):
        # Block the shared predictor so this source is older but still in use.
        release = Event()
        app.state.worker.submit(release.wait, 5)
        try:
            self.start()
            content = clip()
            keys = [self.upload(content).raise_for_status().json()["id"] for _ in range(16)]
            self.assertEqual(len(self.store.sources), 16)
            self.assertNotIn(keys[0], self.store.sources)
            self.assertIn(self.video["id"], self.store.sources)
        finally:
            release.set()
        self.wait("completed")
