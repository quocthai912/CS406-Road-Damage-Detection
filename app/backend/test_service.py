import time
import unittest
from threading import Event
from unittest.mock import patch

from fastapi.testclient import TestClient

from main import app
from runtime import LABELS, Status, load_model


class ServiceTests(unittest.TestCase):
    def wait_for(self, client, state):
        for _ in range(100):
            data = client.get("/api/model/status").json()
            if data["state"] == state:
                return data
            time.sleep(0.01)
        self.fail(f"Expected {state}, got {data}")

    def test_failure_and_single_retry(self):
        release = Event()
        sentinel = object()

        def loader():
            if mock_load.call_count == 1:
                raise FileNotFoundError("test checkpoint")
            if not release.wait(timeout=5):
                raise TimeoutError()
            return sentinel, Status(state="ready", device="CPU")

        with patch("main.load_model", side_effect=loader) as mock_load:
            with self.assertLogs("uvicorn.error", level="ERROR"), TestClient(app) as client:
                error = self.wait_for(client, "error")
                self.assertIsNone(error["device"])
                self.assertEqual(error["classes"], 5)
                try:
                    for _ in range(5):
                        response = client.post("/api/model/retry")
                        self.assertEqual(response.json()["state"], "loading")
                finally:
                    release.set()
                self.wait_for(client, "ready")
                self.assertEqual(client.post("/api/model/retry").json()["state"], "ready")
                self.assertEqual(mock_load.call_count, 2)
                self.assertIs(app.state.service.model, sentinel)

    def test_cpu_checkpoint(self):
        with patch("torch.cuda.is_available", return_value=False):
            model, status = load_model()
        self.assertEqual(model.names, dict(enumerate(LABELS)))
        self.assertEqual(status.device, "CPU")
        self.assertEqual(status.state, "ready")

    def test_inference_device(self):
        import torch

        model, status = load_model()
        actual = model.predictor.results[0].boxes.data.device
        if torch.cuda.is_available():
            self.assertEqual(actual.type, "cuda")
            self.assertEqual(status.device, torch.cuda.get_device_name(actual))
        else:
            self.assertEqual(status.device, "CPU")

    def test_reject_reordered_labels(self):
        with patch("runtime.LABELS", LABELS[::-1]):
            with self.assertRaisesRegex(ValueError, "class mapping"):
                load_model()


