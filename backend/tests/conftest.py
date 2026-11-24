from __future__ import annotations

import io
import json
import wave
from pathlib import Path

import numpy as np
import onnx
import pytest
from fastapi.testclient import TestClient
from onnx import TensorProto, helper, numpy_helper

from backend.app.config import ROOT, AlertPolicy, ModelConfig, Settings
from backend.app.main import create_app


def write_test_model(directory: Path, labels=None) -> Settings:
    """An input-dependent synthetic graph for integration tests, never a trained classifier."""
    directory.mkdir(parents=True, exist_ok=True)
    config = ModelConfig.model_validate_json((ROOT / "models/sirenalert.example.json").read_text())
    config.model_id = "synthetic-test-fixture-not-a-trained-model"
    if labels:
        config.labels = labels
    config_path, model_path = directory / "model.json", directory / "model.onnx"
    config_path.write_text(json.dumps(config.model_dump()), encoding="utf-8")
    nodes = [
        helper.make_node("ReduceMean", ["input"], ["mean"], axes=[1, 2, 3], keepdims=0),
        helper.make_node("Unsqueeze", ["mean", "axes"], ["features"]),
        helper.make_node("MatMul", ["features", "weights"], ["scores"]),
        helper.make_node("Add", ["scores", "bias"], ["logits"]),
    ]
    graph = helper.make_graph(
        nodes,
        "synthetic-test-only",
        [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, 224, 224])],
        [helper.make_tensor_value_info("logits", TensorProto.FLOAT, [1, 3])],
        initializer=[
            numpy_helper.from_array(np.array([1], np.int64), "axes"),
            numpy_helper.from_array(np.array([[0.1, 0, -0.1]], np.float32), "weights"),
            numpy_helper.from_array(np.array([[6, 0, -2]], np.float32), "bias"),
        ],
    )
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 10
    onnx.checker.check_model(model)
    onnx.save(model, model_path)
    return Settings(model_path, config_path, ("http://localhost:5173",), AlertPolicy())


def wav_bytes(seconds=3, rate=16000, channels=1, width=2) -> bytes:
    time = np.arange(int(seconds * rate)) / rate
    samples = (np.sin(2 * np.pi * 440 * time) * 0.25 * 32767).astype("<i2")
    if channels == 2:
        samples = np.repeat(samples[:, None], 2, axis=1)
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(channels)
        audio.setsampwidth(width)
        audio.setframerate(rate)
        audio.writeframes(samples.tobytes())
    return output.getvalue()


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    settings = write_test_model(tmp_path_factory.mktemp("onnx-fixture"))
    with TestClient(create_app(settings)) as test_client:
        yield test_client
