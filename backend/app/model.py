from __future__ import annotations

import hashlib
import logging
import threading
from time import perf_counter

import numpy as np
import onnxruntime as ort

from .config import ModelConfig, Settings
from .preprocessing import audio_to_tensor

logger = logging.getLogger(__name__)


class Detector:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.config: ModelConfig | None = None
        self.session: ort.InferenceSession | None = None
        self.sha256: str | None = None
        self.message = "Model deteksi belum tersedia."
        self.lock = threading.Lock()

    def load(self) -> None:
        if not self.settings.model_path.is_file() or not self.settings.config_path.is_file():
            return
        try:
            config = ModelConfig.model_validate_json(self.settings.config_path.read_text("utf-8"))
            options = ort.SessionOptions()
            options.intra_op_num_threads = 2
            session = ort.InferenceSession(
                str(self.settings.model_path), sess_options=options, providers=["CPUExecutionProvider"]
            )
            inputs = session.get_inputs()
            if len(inputs) != 1 or inputs[0].name != config.input_name:
                raise ValueError("Expected exactly one model input with the configured name")
            if inputs[0].type != "tensor(float)" or len(inputs[0].shape) != 4:
                raise ValueError("Model input must be a rank-4 float32 tensor")
            for actual, expected in zip(inputs[0].shape, config.input_shape):
                if isinstance(actual, int) and actual != expected:
                    raise ValueError("Model input shape does not match preprocessing configuration")
            if config.output_name not in [output.name for output in session.get_outputs()]:
                raise ValueError("Configured output name is absent from model")
            trial = session.run(
                [config.output_name], {config.input_name: np.zeros(config.input_shape, np.float32)}
            )[0]
            self.probabilities(trial, config)
            digest = hashlib.sha256()
            with self.settings.model_path.open("rb") as weights:
                for chunk in iter(lambda: weights.read(1024 * 1024), b""):
                    digest.update(chunk)
            self.config, self.session, self.sha256 = config, session, digest.hexdigest()
            self.message = "Model siap digunakan."
        except Exception:
            logger.exception("Could not initialize the configured SirenAlert model")
            self.message = "Model belum dapat digunakan. Periksa konfigurasi model pada server."

    @property
    def ready(self) -> bool:
        return self.session is not None and self.config is not None

    @staticmethod
    def probabilities(output: np.ndarray, config: ModelConfig) -> np.ndarray:
        if np.asarray(output).shape != (1, 3):
            raise ValueError("Model output must have shape [1, 3]")
        values = np.asarray(output, dtype=np.float64)[0]
        if not np.isfinite(values).all():
            raise ValueError("Model output contains non-finite values")
        if config.output_kind == "logits":
            values = np.exp(values - values.max())
            return values / values.sum()
        if (values < 0).any() or (values > 1).any() or not np.isclose(values.sum(), 1, atol=1e-3):
            raise ValueError("Configured probabilities must be non-negative and sum to one")
        return values / values.sum()

    def predict(self, samples: np.ndarray, rate: int) -> dict:
        if not self.session or not self.config:
            raise RuntimeError("Model not ready")
        started = perf_counter()
        tensor = audio_to_tensor(samples, rate, self.config)
        with self.lock:
            output = self.session.run([self.config.output_name], {self.config.input_name: tensor})[0]
        probabilities = self.probabilities(output, self.config)
        index = int(probabilities.argmax())
        return {
            "label": self.config.labels[index],
            "confidence": float(probabilities[index]),
            "probabilities": dict(zip(self.config.labels, probabilities.tolist())),
            "inference_ms": round((perf_counter() - started) * 1000, 2),
        }
