from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ROOT = Path(__file__).resolve().parents[2]
Label = Literal["ambulance", "firetruck", "traffic"]


class ModelConfig(BaseModel):
    """Versioned contract shared by Python training and browser inference."""

    model_config = ConfigDict(extra="forbid")
    version: Literal[1] = 1
    model_id: str = Field(min_length=1, max_length=100)
    labels: list[Label]
    input_name: str = Field(min_length=1)
    output_name: str = Field(min_length=1)
    output_kind: Literal["logits", "probabilities"] = "logits"
    sample_rate: Literal[16000] = 16000
    window_seconds: Literal[3] = 3
    hop_seconds: Literal[1] = 1
    n_fft: Literal[512, 1024, 2048] = 1024
    hop_length: int = Field(default=256, ge=32, le=1024)
    n_mels: Literal[64, 128] = 128
    f_min: float = Field(default=0, ge=0, lt=8000)
    f_max: float = Field(default=8000, gt=0, le=8000)
    top_db: float = Field(default=80, gt=0, le=120)
    image_width: Literal[224] = 224
    image_height: Literal[224] = 224
    channels: Literal[1, 3] = 3
    layout: Literal["NCHW", "NHWC"] = "NCHW"
    normalization: Literal["db_minmax", "imagenet", "zscore"] = "imagenet"

    @model_validator(mode="after")
    def check_contract(self) -> ModelConfig:
        if len(self.labels) != 3 or set(self.labels) != {"ambulance", "firetruck", "traffic"}:
            raise ValueError("labels must contain each of ambulance, firetruck, traffic exactly once")
        if self.f_min >= self.f_max:
            raise ValueError("f_min must be below f_max")
        if self.hop_length > self.n_fft:
            raise ValueError("hop_length must not exceed n_fft")
        if self.normalization == "imagenet" and self.channels != 3:
            raise ValueError("ImageNet normalization requires three channels")
        return self

    @property
    def input_shape(self) -> tuple[int, ...]:
        if self.layout == "NCHW":
            return (1, self.channels, self.image_height, self.image_width)
        return (1, self.image_height, self.image_width, self.channels)


class AlertPolicy(BaseModel):
    confidence_threshold: float = Field(default=0.8, ge=0.5, le=1)
    consecutive_windows: int = Field(default=3, ge=2, le=10)
    cooldown_seconds: float = Field(default=10, ge=0, le=120)
    max_gap_seconds: float = Field(default=2.5, ge=1, le=10)


@dataclass(frozen=True)
class Settings:
    model_path: Path
    config_path: Path
    origins: tuple[str, ...]
    policy: AlertPolicy
    max_upload_bytes: int = 8 * 1024 * 1024

    @classmethod
    def from_env(cls) -> Settings:
        def resolve(name: str, default: str) -> Path:
            value = Path(os.getenv(name, default))
            return value if value.is_absolute() else ROOT / value

        return cls(
            model_path=resolve("SIRENALERT_MODEL_PATH", "models/sirenalert.onnx"),
            config_path=resolve("SIRENALERT_MODEL_CONFIG", "models/sirenalert.json"),
            origins=tuple(
                origin.strip()
                for origin in os.getenv(
                    "SIRENALERT_ALLOWED_ORIGINS",
                    "http://localhost:5173,http://127.0.0.1:5173,"
                    "http://localhost:4173,http://127.0.0.1:4173",
                ).split(",")
                if origin.strip()
            ),
            policy=AlertPolicy(
                confidence_threshold=float(os.getenv("SIRENALERT_CONFIDENCE_THRESHOLD", "0.8")),
                consecutive_windows=int(os.getenv("SIRENALERT_CONSECUTIVE_WINDOWS", "3")),
                cooldown_seconds=float(os.getenv("SIRENALERT_ALERT_COOLDOWN_SECONDS", "10")),
            ),
        )
