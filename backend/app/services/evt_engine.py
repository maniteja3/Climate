from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats


def fit_gpd(series: pd.Series, threshold: float | None = None) -> dict[str, Any]:
    values = pd.to_numeric(series, errors="coerce").dropna()
    if values.empty:
        raise ValueError("Insufficient observations for GPD fitting.")

    if threshold is None:
        threshold = values.quantile(0.95)
    exceedances = values[values > threshold] - threshold
    if exceedances.empty:
        raise ValueError("The selected threshold produced insufficient exceedances.")

    params = stats.genpareto.fit(exceedances.to_numpy())
    shape, loc, scale = params
    log_likelihood = float(stats.genpareto.logpdf(exceedances, shape, loc, scale).sum())
    n_params = 2
    aic = -2 * log_likelihood + 2 * n_params
    bic = -2 * log_likelihood + n_params * math.log(len(exceedances))

    return {
        "threshold": float(threshold),
        "n_exceedances": int(len(exceedances)),
        "exceedance_ratio": float(len(exceedances) / len(values)),
        "shape": float(shape),
        "scale": float(scale),
        "location": float(loc),
        "log_likelihood": float(log_likelihood),
        "aic": float(aic),
        "bic": float(bic),
        "tail_probability": float(stats.genpareto.sf(1.0, shape, loc, scale)),
        "return_period": float(1.0 / max(stats.genpareto.sf(1.0, shape, loc, scale), 1e-9)),
    }


def fit_gev(values: pd.Series, block_size: str = "annual") -> dict[str, Any]:
    data = pd.to_numeric(values, errors="coerce").dropna()
    if len(data) < 10:
        raise ValueError("Insufficient observations for GEV fitting.")

    params = stats.genextreme.fit(data.to_numpy())
    c, loc, scale = params
    tail_prob = 1 - stats.genextreme.cdf(1.0, c, loc, scale)
    return {
        "shape": float(c),
        "location": float(loc),
        "scale": float(scale),
        "tail_probability": float(tail_prob),
        "return_period": float(1.0 / max(tail_prob, 1e-9)),
        "block_size": block_size,
    }


def compute_return_level_from_gev(gev_params: dict[str, float], return_period: float) -> float:
    xi = gev_params["shape"]
    mu = gev_params["location"]
    sigma = gev_params["scale"]
    prob = 1 - 1 / return_period
    if abs(xi) < 1e-9:
        return mu - sigma * math.log(prob)
    return mu + (sigma / xi) * ((-math.log(prob)) ** (-xi) - 1)


def compute_return_level_from_gpd(gpd_params: dict[str, float], return_period: float) -> float:
    threshold = gpd_params["threshold"]
    scale = gpd_params["scale"]
    shape = gpd_params["shape"]
    exceedance_prob = 1 / return_period
    if abs(shape) < 1e-9:
        return threshold + scale * (-math.log(exceedance_prob))
    return threshold + (scale / shape) * ((exceedance_prob ** (-shape)) - 1)
