import json
import logging
import os
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent
WEIGHTS = ROOT.parents[1] / "weights/yolov5su_coordatt_5cls.pt"
CONFIG = json.loads((ROOT.parent / "model.json").read_text(encoding="utf-8"))
LABELS = tuple(CONFIG["labels"])
SIZE = CONFIG["input_size"]
log = logging.getLogger("uvicorn.error")


class Status(BaseModel):
    state: Literal["loading", "ready", "error"]
    model: str = CONFIG["model"]
    input_size: int = SIZE
    classes: int = len(LABELS)
    device: str | None = None


def load_model():
    # Keep slow imports and checkpoint deserialization off the API event loop.
    if not WEIGHTS.is_file():
        raise FileNotFoundError(WEIGHTS)
    os.environ["YOLO_OFFLINE"] = "true"
    os.environ["YOLO_AUTOINSTALL"] = "false"
    os.environ["YOLO_CONFIG_DIR"] = str(ROOT / ".runtime")
    import torch
    from custom_attn import CoordAtt
    from ultralytics import YOLO

    model = YOLO(WEIGHTS, task="detect")
    if model.names != dict(enumerate(LABELS)):
        raise ValueError(f"Unexpected class mapping: {model.names}")
    if not any(isinstance(layer, CoordAtt) for layer in model.model.modules()):
        raise ValueError("Missing Coordinate Attention")

    devices = ["cuda:0", "cpu"] if torch.cuda.is_available() else ["cpu"]
    for device in devices:
        try:
            result, = model.predict(source=str(ROOT / "road.png"), device=device,
                                    imgsz=SIZE, rect=False, conf=0.2212, iou=0.60,
                                    verbose=False, save=False)
            # Ultralytics may keep the original module on CPU while predicting on CUDA.
            actual = result.boxes.data.device
            if actual.type == "cuda":
                torch.cuda.synchronize(actual)
            name = torch.cuda.get_device_name(actual) if actual.type == "cuda" else "CPU"
            log.info("Warm-up on %s (%s), %d boxes, labels %s",
                     name, actual, len(result.boxes), model.names)
            return model, Status(state="ready", device=name, classes=len(model.names))
        except Exception:
            if device == "cpu":
                raise
            log.exception("CUDA warm-up failed, retrying on CPU")
            model.predictor = None
            model.cpu()



