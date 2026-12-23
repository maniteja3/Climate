from __future__ import annotations

from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.services.data_quality import calculate_data_quality, load_climate_dataset
from app.services.evt_engine import fit_gpd, fit_gev

DATASET_PATH = Path(__file__).resolve().parents[2] / "data" / "processed" / "sample_climate_dataset.csv"


def test_real_dataset_loads():
    df = load_climate_dataset(DATASET_PATH)
    assert not df.empty
    assert {"station_id", "date", "temperature"}.issubset(df.columns)


def test_data_quality_metrics_are_valid():
    df = pd.read_csv(DATASET_PATH)
    metrics = calculate_data_quality(df)
    assert metrics["completeness"] > 0
    assert metrics["overall_quality"] > 0


def test_evt_models_fit_on_real_observations():
    df = pd.read_csv(DATASET_PATH)
    temp = pd.to_numeric(df["temperature"], errors="coerce").dropna()
    gpd = fit_gpd(temp, threshold=temp.quantile(0.95))
    gev = fit_gev(temp)
    assert gpd["n_exceedances"] > 0
    assert gpd["shape"] is not None
    assert gev["return_period"] > 0


def test_api_health_and_latest_data():
    client = TestClient(app)
    response = client.get("/api/system/health")
    assert response.status_code == 200
    assert response.json()["database"] in {"connected", "offline"}

    latest = client.get("/api/climate/latest")
    assert latest.status_code == 200
    payload = latest.json()
    assert "temperature" in payload


def test_monitoring_summary_endpoint_works():
    client = TestClient(app)
    response = client.get("/api/monitoring/summary")
    assert response.status_code == 200
    payload = response.json()
    assert payload["station_id"]
    assert "risk_level" in payload


def test_research_summary_endpoint_works():
    client = TestClient(app)
    response = client.get("/api/research/summary")
    assert response.status_code == 200
    payload = response.json()
    assert "dataset_rows" in payload
    assert "return_period" in payload


def test_gpd_endpoint_accepts_null_threshold():
    client = TestClient(app)
    response = client.post("/api/evt/gpd", json={"variable": "temperature", "threshold": None})

    assert response.status_code == 200
    assert response.json()["n_exceedances"] > 0


def test_model_comparison_endpoint_works():
    client = TestClient(app)
    response = client.get("/api/research/model-comparison")
    assert response.status_code == 200
    payload = response.json()
    assert "leader" in payload
    assert payload["leader"] is None
    assert "not directly rankable" in payload["comparison_note"]
    assert "models" in payload
    assert len(payload["models"]) >= 3
