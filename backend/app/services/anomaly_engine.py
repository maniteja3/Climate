from __future__ import annotations

from typing import Any

import numpy as np


def classify_risk(score: float) -> str:
    if score >= 0.85:
        return "Critical"
    if score >= 0.6:
        return "Warning"
    if score >= 0.35:
        return "Watch"
    return "Normal"


def detect_hybrid_anomaly(observed: float, forecast: float, tail_probability: float, residual_scale: float = 1.0) -> dict[str, Any]:
    residual = observed - forecast
    residual_z = abs(residual) / max(residual_scale, 1e-9)
    risk_signal = min(1.0, max(0.0, tail_probability))
    anomaly_score = min(1.0, 0.6 * residual_z / 10.0 + 0.4 * risk_signal)
    return {
        "observed": float(observed),
        "forecast": float(forecast),
        "residual": float(residual),
        "tail_probability": float(tail_probability),
        "anomaly_score": float(anomaly_score),
        "risk_level": classify_risk(float(anomaly_score)),
    }
