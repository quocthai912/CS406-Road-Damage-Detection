"""History invariants in a disposable FastAPI lifespan."""
import csv
import time
import unittest
from io import StringIO
from threading import Event
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from analysis import detections
from main import app
from runtime import Status
from test_video import clip


class HistoryTests(unittest.TestCase):
    def setUp(self):
        ready = Status(state="ready", device="CPU")
        self.enterContext(patch("main.load_model", return_value=(object(), ready)))
        self.predict = self.enterContext(patch("video.predict", return_value=detections(
            [(0, 1, 10, 11, .6, 4), (3, 2, 12, 15, .8, 4)], 64, 96)))
        self.client = self.enterContext(TestClient(app))
        self.store = app.state.videos
        self.source = self.client.post("/api/video/upload", files={"file": ("Road.mp4", clip())}).json()["id"]
        self.assertEqual(self.history()["total"], 0)

    def history(self):
        return self.client.get("/api/history").raise_for_status().json()

    def start(self):
        key = str(uuid4())
        self.client.post("/api/video/jobs", json={"video_id": self.source, "id": key}).raise_for_status()
        return key

    def wait(self, key, status="completed"):
        for _ in range(300):
            if self.store.jobs[key].status == status:
                return self.store.jobs[key]
            time.sleep(.01)
        self.fail("Timed out waiting for " + status)

    def delete(self, key):
        return self.client.delete("/api/history/" + key)

    def clear(self, listing):
        return self.client.delete("/api/history", params={"revision_id": listing["revision"]})

    def test_shared_source_and_conflicting_clear(self):
        first = self.wait(self.start())
        previous = self.history()
        second = self.wait(self.start())
        current = self.history()
        self.assertEqual(len(current["items"]), 2)
        row = current["items"][0]
        self.assertNotIn("detections", row)
        self.assertEqual((row["count"], row["hits"]), (8, 4))
        self.assertEqual(self.clear(previous).status_code, 409)
        first.exporting = True
        self.assertEqual(self.clear(current).status_code, 409)
        self.assertEqual(self.history(), current)
        first.exporting = False
        self.delete(first.id).raise_for_status()
        self.assertFalse(first.folder.exists())
        self.assertTrue(second.media.exists())
        self.assertEqual(self.client.get("/api/video/jobs/" + second.id + "/frames").status_code, 200)
        self.assertEqual(self.client.post("/api/video/jobs", json={"video_id": self.source, "id": first.id}).status_code, 410)
        self.clear(self.history()).raise_for_status()
        self.assertFalse(second.media.parent.exists())

    def test_missing_media_preserves_csv(self):
        job = self.wait(self.start())
        job.media.unlink()
        info = self.client.get("/api/history/" + job.id).json()
        self.assertFalse(info["available"])
        self.assertTrue(info["metadata"])
        res = self.client.post("/api/video/jobs/"+job.id+"/export/csv", params={"token": str(uuid4())})
        rows = list(csv.DictReader(StringIO(res.raise_for_status().text)))
        self.assertEqual(len(rows), 8)
        self.assertEqual(self.predict.call_count, 4)

    def test_clear_during_rerun_and_failure(self):
        old = self.wait(self.start())
        gate = Event()
        app.state.worker.submit(gate.wait, 5)
        try:
            active = self.start()
            self.assertEqual(self.history()["total"], 1)
            self.clear(self.history()).raise_for_status()
            self.assertTrue(old.media.exists())
            self.assertFalse(old.folder.exists())
            self.client.post("/api/video/jobs/"+active+"/cancel").raise_for_status()
        finally:
            gate.set()
        self.wait(active, "cancelled")
        self.assertEqual(self.history()["total"], 0)
        self.predict.side_effect = RuntimeError("unavailable")
        with self.assertLogs("uvicorn.error", level="ERROR"):
            self.wait(self.start(), "failed")
        self.assertEqual(self.history()["total"], 0)

    def test_eviction_protects_saved_video(self):
        saved = self.wait(self.start())
        self.store.touched[self.source] = 0
        for _ in range(16):
            self.client.post("/api/video/upload", files={"file": ("test.mp4", clip())}).raise_for_status()
        self.assertTrue(saved.media.is_file())
        self.assertEqual(self.history()["total"], 1)
        self.assertEqual(self.client.delete("/api/video/" + self.source).status_code, 409)
        self.assertEqual(self.client.get("/api/history/" + saved.id + "/thumbnail").status_code, 200)
