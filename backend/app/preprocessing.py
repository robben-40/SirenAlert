"""Reuse audio_to_tensor in training; browser parity is covered by golden fixtures."""

from __future__ import annotations

import io
import math
import wave

import librosa
import numpy as np
from scipy.signal import resample_poly

from .config import ModelConfig


def decode_wav(data: bytes, max_seconds: int = 30) -> tuple[np.ndarray, int]:
    try:
        with wave.open(io.BytesIO(data), "rb") as audio:
            rate, channels = audio.getframerate(), audio.getnchannels()
            frames = audio.getnframes()
            if audio.getsampwidth() != 2 or audio.getcomptype() != "NONE":
                raise ValueError("Gunakan WAV PCM 16-bit tanpa kompresi.")
            if channels not in (1, 2) or not 8000 <= rate <= 96000:
                raise ValueError("WAV harus mono/stereo dengan sample rate 8–96 kHz.")
            if frames == 0 or frames > rate * max_seconds:
                raise ValueError(f"Durasi audio harus lebih dari 0 dan maksimal {max_seconds} detik.")
            raw = audio.readframes(frames)
            if len(raw) != frames * channels * 2:
                raise ValueError("File WAV tidak lengkap atau rusak.")
    except (wave.Error, EOFError) as exc:
        raise ValueError("File tidak dapat dibaca. Gunakan WAV PCM 16-bit.") from exc
    samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    return samples.reshape(-1, channels).mean(axis=1), rate


def resample(samples: np.ndarray, source_rate: int, target_rate: int) -> np.ndarray:
    if source_rate == target_rate:
        return np.asarray(samples, dtype=np.float32)
    factor = math.gcd(source_rate, target_rate)
    return resample_poly(samples, target_rate // factor, source_rate // factor).astype(np.float32)


def resize_bilinear(image: np.ndarray, height: int, width: int) -> np.ndarray:
    """Half-pixel coordinates with edge clamping, also implemented in TypeScript."""
    y = np.clip((np.arange(height) + 0.5) * image.shape[0] / height - 0.5, 0, image.shape[0] - 1)
    x = np.clip((np.arange(width) + 0.5) * image.shape[1] / width - 0.5, 0, image.shape[1] - 1)
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    y1, x1 = np.minimum(y0 + 1, image.shape[0] - 1), np.minimum(x0 + 1, image.shape[1] - 1)
    wy, wx = (y - y0)[:, None], (x - x0)[None, :]
    top = image[y0[:, None], x0] * (1 - wx) + image[y0[:, None], x1] * wx
    bottom = image[y1[:, None], x0] * (1 - wx) + image[y1[:, None], x1] * wx
    return (top * (1 - wy) + bottom * wy).astype(np.float32)


def audio_to_tensor(samples: np.ndarray, sample_rate: int, config: ModelConfig) -> np.ndarray:
    samples = resample(samples, sample_rate, config.sample_rate)
    size = config.sample_rate * config.window_seconds
    samples = np.pad(samples[:size], (0, max(0, size - len(samples))))
    mel = librosa.feature.melspectrogram(
        y=samples,
        sr=config.sample_rate,
        n_fft=config.n_fft,
        hop_length=config.hop_length,
        n_mels=config.n_mels,
        fmin=config.f_min,
        fmax=config.f_max,
        center=True,
        pad_mode="reflect",
        power=2.0,
        htk=False,
        norm="slaney",
    )
    db = librosa.power_to_db(mel, ref=np.max, top_db=config.top_db)
    if config.normalization == "zscore":
        scaled = (db - db.mean()) / (db.std() + 1e-6)
    else:
        scaled = np.clip((db + config.top_db) / config.top_db, 0, 1)
    image = resize_bilinear(
        scaled,
        config.image_height,
        config.image_width,
    )
    tensor = np.repeat(image[None, :, :], config.channels, axis=0)
    if config.normalization == "imagenet":
        means = np.array([0.485, 0.456, 0.406], dtype=np.float32)[:, None, None]
        stds = np.array([0.229, 0.224, 0.225], dtype=np.float32)[:, None, None]
        tensor = (tensor - means) / stds
    if config.layout == "NHWC":
        tensor = tensor.transpose(1, 2, 0)
    return np.ascontiguousarray(tensor[None, ...], dtype=np.float32)
