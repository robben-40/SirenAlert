import hashlib
import json
from dataclasses import replace

import numpy as np
from fastapi.testclient import TestClient

from backend.app.config import AlertPolicy, Settings
from backend.app.main import create_app
from backend.app.preprocessing import decode_wav
from backend.tests.conftest import wav_bytes, write_test_model


def test_missing_model_never_generates_predictions(tmp_path):
    settings = Settings(tmp_path / "absent.onnx", tmp_path / "absent.json", (), AlertPolicy())
    with TestClient(create_app(settings)) as client:
        status = client.get("/api/v1/status")
        assert status.status_code == 200
        assert status.json()["mode"] == "on-device"
        assert status.json()["ready"] is False
        assert status.json()["config"] is None
        assert client.get("/api/v1/model").status_code == 503
        assert client.post("/api/v1/predict", content=wav_bytes()).status_code == 503


def test_model_distribution_checksum_and_cors(client):
    status = client.get("/api/v1/status", headers={"Origin": "http://localhost:5173"})
    assert status.headers["cache-control"] == "no-store"
    assert status.headers["access-control-allow-origin"] == "http://localhost:5173"
    metadata = status.json()
    assert metadata["ready"] is True
    assert metadata["config"]["window_seconds"] == 3
    assert metadata["config"]["hop_seconds"] == 1
    model = client.get("/api/v1/model")
    assert hashlib.sha256(model.content).hexdigest() == metadata["sha256"]
    assert "access-control-allow-origin" not in client.get(
        "/api/v1/status", headers={"Origin": "https://unlisted.example"}
    ).headers


def test_real_onnx_upload_pipeline_and_overlapping_windows(client):
    response = client.post("/api/v1/predict", content=wav_bytes(5), headers={"Content-Type": "audio/wav"})
    assert response.status_code == 200, response.text
    result = response.json()
    assert [item["offset_seconds"] for item in result["predictions"]] == [0, 1, 2]
    assert result["siren_detected"] is True
    assert result["confirmed_label"] == "ambulance"
    for prediction in result["predictions"]:
        assert 0.99 < prediction["confidence"] <= 1
        assert abs(sum(prediction["probabilities"].values()) - 1) < 1e-6


def test_uploads_do_not_accumulate_confirmation_across_users(client):
    for _ in range(3):
        result = client.post("/api/v1/predict", content=wav_bytes(3), headers={"Content-Type": "audio/wav"}).json()
        assert len(result["predictions"]) == 1
        assert result["siren_detected"] is False


def test_upload_validation(client):
    assert client.post("/api/v1/predict", content=b"bad", headers={"Content-Type": "audio/mpeg"}).status_code == 415
    assert client.post("/api/v1/predict", content=b"not wav", headers={"Content-Type": "audio/wav"}).status_code == 422
    assert client.post("/api/v1/predict", content=wav_bytes(31), headers={"Content-Type": "audio/wav"}).status_code == 422
    assert client.post("/api/v1/predict", content=wav_bytes(1, width=1), headers={"Content-Type": "audio/wav"}).status_code == 422
    assert client.post("/api/v1/predict", content=wav_bytes()[:-20], headers={"Content-Type": "audio/wav"}).status_code == 422


def test_upload_limit_and_label_order(tmp_path):
    settings = write_test_model(tmp_path, labels=["firetruck", "traffic", "ambulance"])
    with TestClient(create_app(settings)) as client:
        result = client.post("/api/v1/predict", content=wav_bytes(3), headers={"Content-Type": "audio/wav"}).json()
        assert result["predictions"][0]["label"] == "firetruck"
    with TestClient(create_app(replace(settings, max_upload_bytes=1000))) as client:
        assert client.post("/api/v1/predict", content=wav_bytes(), headers={"Content-Type": "audio/wav"}).status_code == 413


def test_incompatible_model_is_not_served(tmp_path):
    settings = write_test_model(tmp_path)
    config = json.loads(settings.config_path.read_text())
    config["channels"] = 1
    config["normalization"] = "db_minmax"
    settings.config_path.write_text(json.dumps(config))
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/v1/status").json()["ready"] is False


def test_stereo_downmix():
    samples, rate = decode_wav(wav_bytes(1, channels=2))
    assert samples.shape == (16000,)
    assert rate == 16000
    assert np.isfinite(samples).all()
