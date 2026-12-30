import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Event
from unittest.mock import patch
from uuid import UUID

from fastapi.testclient import TestClient
from PIL import Image

from analysis import MAX_BYTES, detections
from main import app
from runtime import LABELS, ROOT, Status

URL = "/api/image/analyze"


def encoded(fmt, size=(80, 48), **options):
    out = BytesIO()
    Image.new("RGB", size, "red").save(out, fmt, **options)
    return out.getvalue()


class AnalysisTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = cls.enterClassContext(TestClient(app))
        for _ in range(1200):
            state = cls.client.get("/api/model/status").json()["state"]
            if state != "loading":
                break
            time.sleep(0.05)
        if state != "ready":
            raise RuntimeError("Model did not become ready")
        cls.model = app.state.service.model
        cls.road = (ROOT / "road.png").read_bytes()

    def upload(self, content, name="road.png", **settings):
        return self.client.post(URL, files={"file": (name, content)}, data=settings)

    def test_checkpoint_and_config(self):
        predictor = self.model.predictor
        result = self.upload(self.road).raise_for_status().json()
        self.assertTrue(UUID(result["id"]))
        self.assertEqual(result["config"], {"imgsz": 640, "conf": 0.2212, "iou": 0.60})
        self.assertEqual(result["device"], app.state.service.status.device)
        self.assertGreater(result["inference_ms"], 0)
        self.assertGreaterEqual(result["total_ms"], result["inference_ms"])
        self.assertTrue(result["detections"])
        ids = set()
        for item in result["detections"]:
            ids.add(item["id"])
            self.assertEqual(item["class_name"], LABELS[item["class_id"]])
            self.assertTrue(0.2212 <= item["confidence"] <= 1)
            x1, y1, x2, y2 = item["box"]
            self.assertTrue(0 <= x1 < x2 <= result["image"]["width"])
            self.assertTrue(0 <= y1 < y2 <= result["image"]["height"])
        self.assertEqual(len(ids), len(result["detections"]))
        empty = self.upload(self.road, conf=1, iou=0).raise_for_status().json()
        self.assertNotEqual(empty["id"], result["id"])
        self.assertEqual(empty["detections"], [])
        self.assertIs(self.model.predictor, predictor)
        self.assertIsNone(predictor.results)

    def test_formats_and_exif(self):
        exif = Image.Exif()
        exif[274] = 6
        for fmt in ("JPEG", "WEBP", "PNG"):
            with self.subTest(fmt=fmt):
                data = encoded(fmt, exif=exif)
                info = self.upload(data, "rotated." + fmt.lower()).raise_for_status().json()["image"]
                self.assertEqual((info["width"], info["height"]), (48, 80))

    def test_invalid_input(self):
        with patch.object(self.model, "predict") as predict:
            for data in (
                b"not an image", encoded("PNG")[:50], encoded("GIF"),
                encoded("JPEG", (12, 50)), encoded("WEBP", (12001, 16)),
                encoded("PNG", save_all=True, append_images=[Image.new("RGB", (80, 48))]),
            ):
                self.assertEqual(self.upload(data).status_code, 422)
            for delta in (1, 65537):
                self.assertEqual(self.upload(bytes(MAX_BYTES + delta)).status_code, 413)
            file = ("file", ("valid.jpg", encoded("JPEG")))
            self.assertEqual(self.client.post(URL, files=[file, file]).status_code, 400)
            for settings in ({"conf": "NaN"}, {"iou": -1}, {"conf": 1.2}):
                self.assertEqual(self.upload(file[1][1], **settings).status_code, 422)
            predict.assert_not_called()

    def test_clip_and_discard_degenerate_boxes(self):
        items = detections([(-1, 4, 120, 30, .8, 0), (6, 8, 6, 19, .9, 1)], 80, 28)
        self.assertEqual([item.box for item in items], [(0, 4, 80, 28)])
        with self.assertRaises(ValueError):
            detections([(float("nan"), 1, 20, 30, .8, 0)], 80, 28)

    def test_unavailable_and_failed_inference(self):
        for state in ("error", "loading"):
            with patch.object(app.state.service, "status", Status(state=state)):
                self.assertEqual(self.upload(self.road).status_code, 503)
        with self.assertLogs("uvicorn.error", level="ERROR"):
            with patch.object(self.model, "predict", side_effect=RuntimeError("test failure")):
                self.assertEqual(self.upload(self.road).status_code, 500)
        self.assertEqual(self.upload(self.road).status_code, 200)

    def test_serial_predictions_leave_status_responsive(self):
        started, release = Event(), Event()
        predict = self.model.predict

        def delayed(*args, **kwargs):
            started.set()
            if not release.wait(timeout=5):
                raise TimeoutError()
            return predict(*args, **kwargs)

        with patch.object(self.model, "predict", side_effect=delayed) as mock:
            with ThreadPoolExecutor(3) as pool:
                first = pool.submit(self.upload, self.road, conf=1)
                try:
                    self.assertTrue(started.wait(timeout=5))
                    second = pool.submit(self.upload, self.road)
                    status = pool.submit(self.client.get, "/api/model/status")
                    self.assertEqual(status.result(timeout=2).json()["state"], "ready")
                    self.assertEqual(mock.call_count, 1)
                finally:
                    release.set()
                self.assertEqual(first.result().json()["detections"], [])
                self.assertTrue(second.result().json()["detections"])
                self.assertEqual(mock.call_count, 2)
