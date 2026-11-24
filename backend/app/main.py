from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from .config import ROOT, Settings
from .model import Detector
from .preprocessing import decode_wav, resample

load_dotenv(ROOT / "backend" / ".env")
logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    detector = Detector(settings)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await run_in_threadpool(detector.load)
        yield

    app = FastAPI(title="SirenAlert API", version="0.1.0", lifespan=lifespan)
    app.state.detector = detector
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
        expose_headers=["ETag"],
    )

    @app.get("/api/v1/status")
    def status(response: Response):
        response.headers["Cache-Control"] = "no-store"
        return {
            "ready": detector.ready,
            "message": detector.message,
            "mode": "on-device",
            "sha256": detector.sha256,
            "config": detector.config.model_dump() if detector.config else None,
            "alert_policy": settings.policy.model_dump(),
        }

    @app.get("/api/v1/model")
    def download_model():
        if not detector.ready:
            raise HTTPException(503, detector.message)
        return FileResponse(
            settings.model_path,
            media_type="application/octet-stream",
            headers={"ETag": f'"{detector.sha256}"', "Cache-Control": "no-cache"},
        )

    @app.post("/api/v1/predict")
    async def upload_fallback(request: Request):
        """Explicit WAV upload only. Live microphone audio never uses this endpoint."""
        if not detector.ready:
            raise HTTPException(503, detector.message)
        if request.headers.get("content-type", "").split(";")[0] not in {
            "audio/wav", "audio/x-wav", "application/octet-stream"
        }:
            raise HTTPException(415, "Unggah file WAV PCM 16-bit.")
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > settings.max_upload_bytes:
                raise HTTPException(413, "Ukuran file maksimal 8 MB.")
            body.extend(chunk)

        def analyze():
            samples, rate = decode_wav(bytes(body))
            config = detector.config
            assert config is not None
            samples = resample(samples, rate, config.sample_rate)
            window = config.sample_rate * config.window_seconds
            hop = config.sample_rate * config.hop_seconds
            offsets = range(0, max(1, len(samples) - window + 1), hop)
            predictions = []
            streak, previous, confirmed = 0, None, None
            for offset in offsets:
                result = detector.predict(samples[offset:offset + window], config.sample_rate)
                result["offset_seconds"] = offset / config.sample_rate
                predictions.append(result)
                candidate = result["label"]
                if candidate == "traffic" or result["confidence"] < settings.policy.confidence_threshold:
                    streak, previous = 0, None
                    continue
                streak = streak + 1 if previous == candidate else 1
                previous = candidate
                if streak >= settings.policy.consecutive_windows and confirmed is None:
                    confirmed = candidate
            return {
                "model_id": config.model_id,
                "duration_seconds": round(len(samples) / config.sample_rate, 3),
                "predictions": predictions,
                "siren_detected": confirmed is not None,
                "confirmed_label": confirmed,
            }

        try:
            return await run_in_threadpool(analyze)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except Exception as exc:
            logger.exception("Audio upload inference failed")
            raise HTTPException(500, "Analisis audio gagal. Silakan coba lagi.") from exc

    frontend = ROOT / "frontend" / "dist"
    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
    return app


app = create_app()
