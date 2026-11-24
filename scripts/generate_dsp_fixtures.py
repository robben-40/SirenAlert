"""Regenerate browser parity samples using the Python training preprocessing."""

import json
from pathlib import Path

import numpy as np

from backend.app.config import ROOT, ModelConfig
from backend.app.preprocessing import audio_to_tensor


def make_audio():
    samples = np.empty(48000, np.float32)
    state = 17
    for i in range(len(samples)):
        state = (1664525 * state + 1013904223) & 0xFFFFFFFF
        t = i / 16000
        samples[i] = (
            0.4 * np.sin(2 * np.pi * 440 * t)
            + 0.2 * np.sin(2 * np.pi * (730 * t + 90 * t * t))
            + 0.05 * (state / 2**32 - 0.5)
        )
    return samples


if __name__ == "__main__":
    config = ModelConfig.model_validate_json((ROOT / "models/sirenalert.example.json").read_text())
    variants = [config, config.model_copy(update={
        "n_fft": 512, "n_mels": 64, "layout": "NHWC", "channels": 1, "normalization": "db_minmax",
    })]
    fixtures = []
    for variant in variants:
        tensor = audio_to_tensor(make_audio(), 16000, variant)
        indices = sorted(set([0, 1, 223, 224, 50175] + np.linspace(0, tensor.size - 1, 150).astype(int).tolist()))
        fixtures.append({
            "config": variant.model_dump(), "shape": list(tensor.shape),
            "indices": indices, "values": tensor.flatten()[indices].tolist(),
        })
    target = Path("frontend/src/lib/fixtures/preprocessing.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(fixtures, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {target}")
