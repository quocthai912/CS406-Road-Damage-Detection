from contextlib import asynccontextmanager
from datetime import datetime, timezone
from math import isfinite
from pathlib import PureWindowsPath
from time import perf_counter
from uuid import uuid4

from fastapi import HTTPException, Request
from PIL import Image, ImageOps
from PIL.Image import open as open_image
from pydantic import BaseModel, Field, ValidationError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from runtime import CONFIG, LABELS, SIZE

MAX_BYTES = 20 * 1024 * 1024


class Settings(BaseModel, extra="forbid"):
    imgsz: int = SIZE
    conf: float = Field(default=0.2212, ge=0, le=1)
    iou: float = Field(default=0.60, ge=0, le=1)


class ImageInfo(BaseModel):
    name: str
    width: int
    height: int


class Detection(BaseModel):
    id: str
    class_id: int
    class_name: str
    confidence: float = Field(ge=0, le=1)
    box: tuple[float, float, float, float]


class Analysis(BaseModel):
    id: str
    created_at: datetime
    image: ImageInfo
    model: str
    device: str
    config: Settings
    inference_ms: float
    total_ms: float
    detections: list[Detection]


async def limited_stream(request: Request):
    # Bound multipart overhead and chunked uploads before spooling large files.
    remaining = MAX_BYTES + 65536
    async for chunk in request.stream():
        remaining -= len(chunk)
        if remaining < 0:
            raise HTTPException(413, "Choose an image up to 20 MiB.")
        yield chunk


@asynccontextmanager
async def read_upload(request: Request):
    if request.headers.get("content-type", "").split(";")[0].lower() != "multipart/form-data":
        raise HTTPException(415, "Upload one image as multipart form data.")
    parser = MultiPartParser(
        request.headers, limited_stream(request), max_files=1, max_fields=2, max_part_size=128
    )
    try:
        form = await parser.parse()
    except MultiPartException as exc:
        raise HTTPException(400, "Choose one image and valid thresholds.") from exc

    try:
        file = form.get("file")
        if not isinstance(file, UploadFile) or not file.filename or len(form.getlist("file")) != 1:
            raise HTTPException(400, "Choose a single image.")
        if file.size is None or file.size > MAX_BYTES:
            raise HTTPException(413, "Choose an image up to 20 MiB.")
        if len(form) != len(form.multi_items()) or set(form) - {"file", "conf", "iou"}:
            raise HTTPException(400, "Use only file, conf and iou once each.")
        try:
            config = Settings(**{k: v for k, v in form.items() if k != "file"})
        except ValidationError as exc:
            raise HTTPException(422, "Thresholds must be numbers between 0 and 1.") from exc
        yield file, config
    finally:
        await form.close()


def decode(file: UploadFile) -> Image.Image:
    try:
        # Use Pillow directly. Ultralytics patches Image.open to probe HEIF on bad input.
        with open_image(file.file, formats=("JPEG", "PNG", "WEBP")) as image:
            w, h = image.size
            if min(w, h) < 16 or max(w, h) > 12000 or w * h > 25_000_000:
                raise HTTPException(422, "Use 16–12000 px per side and at most 25 megapixels.")
            if getattr(image, "is_animated", False):
                raise HTTPException(422, "Choose a single still image.")
            ImageOps.exif_transpose(image, in_place=True)
            return image.copy()
    except (OSError, EOFError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Choose a readable JPEG, PNG or WebP image.") from exc


def detections(rows, width: int, height: int) -> list[Detection]:
    items = []
    for x1, y1, x2, y2, confidence, label in rows:
        if not all(map(isfinite, (x1, y1, x2, y2))) or label not in range(len(LABELS)):
            raise ValueError("Invalid prediction")
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(width, x2), min(height, y2)
        if x2 <= x1 or y2 <= y1:
            continue
        items.append(Detection(
            id=f"D{len(items) + 1:03d}", class_id=int(label), class_name=LABELS[int(label)],
            confidence=confidence, box=(x1, y1, x2, y2),
        ))
    return items


def analyze(model, file: UploadFile, config: Settings, start: float) -> Analysis:
    import torch

    with decode(file) as image:
        width, height = image.size
        predictor = model.predictor
        try:
            result, = model.predict(
                image, **config.model_dump(), device=predictor.args.device,
                rect=False, verbose=False, save=False,
            )
            device = result.boxes.data.device
            items = detections(result.boxes.data.tolist(), width, height)
            return Analysis(
                id=str(uuid4()),
                created_at=datetime.now(timezone.utc),
                image=ImageInfo(
                    name=PureWindowsPath(file.filename).name, width=width, height=height
                ),
                model=CONFIG["model"],
                device=torch.cuda.get_device_name(device) if device.type == "cuda" else "CPU",
                config=config,
                inference_ms=result.speed["inference"],
                total_ms=(perf_counter() - start) * 1000,
                detections=items,
            )
        finally:
            # Ultralytics retains references to the previous input and result.
            predictor.results = predictor.batch = predictor.dataset = None
