from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd


def load_climate_dataset(path: str | Path) -> pd.DataFrame:
    dataset_path = Path(path)
    if not dataset_path.exists():
        raise FileNotFoundError(f"Climate dataset not found: {dataset_path}")
    df = pd.read_csv(dataset_path)
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
    if "timestamp" in df.columns:
        df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")
    return df.sort_values(by=["date" if "date" in df.columns else "timestamp"]).reset_index(drop=True)


def calculate_data_quality(df: pd.DataFrame) -> dict:
    if df.empty:
        return {
            "completeness": 0.0,
            "validity": 0.0,
            "temporal_coverage": 0.0,
            "duplicate_records": 0,
            "overall_quality": 0.0,
        }

    required = ["temperature", "precipitation", "wind_speed", "dew_point", "sea_level_pressure"]
    available_cols = [c for c in required if c in df.columns]

    total_cells = df.shape[0] * max(len(available_cols), 1)
    non_missing = df[available_cols].notna().sum().sum() if available_cols else 0
    completeness = (non_missing / total_cells) * 100 if total_cells else 0.0

    valid_rows = 0
    for col in available_cols:
        series = pd.to_numeric(df[col], errors="coerce")
        valid_rows += int(series.notna().sum())
    validity = (valid_rows / total_cells) * 100 if total_cells else 0.0

    if "date" in df.columns and df["date"].notna().any():
        date_series = pd.to_datetime(df["date"], errors="coerce")
        if date_series.notna().any():
            min_date = date_series.min()
            max_date = date_series.max()
            temporal_coverage = 100.0 if pd.notna(min_date) and pd.notna(max_date) else 0.0
        else:
            temporal_coverage = 0.0
    else:
        temporal_coverage = 100.0

    duplicate_records = int(df.duplicated(subset=["date"] if "date" in df.columns else ["timestamp"]).sum()) if any(col in df.columns for col in ["date", "timestamp"]) else 0

    overall_quality = float(np.clip((completeness * 0.5) + (validity * 0.3) + (temporal_coverage * 0.2), 0, 100))

    return {
        "completeness": round(float(completeness), 2),
        "validity": round(float(validity), 2),
        "temporal_coverage": round(float(temporal_coverage), 2),
        "duplicate_records": duplicate_records,
        "overall_quality": round(float(overall_quality), 2),
    }
