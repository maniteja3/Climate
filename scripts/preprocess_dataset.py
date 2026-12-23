from __future__ import annotations

import argparse
from pathlib import Path

import pandas as pd


def normalize_noaa_gsod(raw_path: Path, output_path: Path) -> pd.DataFrame:
    df = pd.read_csv(raw_path)
    df.columns = [str(col).strip() for col in df.columns]
    rename_map = {
        "STATION": "station_id",
        "STN---": "station_id",
        "WBAN": "wban",
        "DATE": "date",
        "YEARMODA": "date",
        "TEMP": "temperature",
        "MAX": "max_temperature",
        "MIN": "min_temperature",
        "PRCP": "precipitation",
        "WDSP": "wind_speed",
        "DEWP": "dew_point",
        "SLP": "sea_level_pressure",
        "VISIB": "visibility",
    }
    normalized = {}
    for col in df.columns:
        key = col.strip()
        normalized[col] = rename_map.get(key, key.lower())
    df = df.rename(columns=normalized)

    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
        if df["date"].dt.strftime("%Y%m%d").notna().all():
            df["date"] = pd.to_datetime(df["date"], format="%Y%m%d", errors="coerce")

    numeric_columns = [
        "temperature", "max_temperature", "min_temperature", "precipitation",
        "wind_speed", "dew_point", "sea_level_pressure", "visibility",
    ]
    for col in numeric_columns:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    if "station_id" in df.columns:
        df["station_id"] = df["station_id"].astype(str).str.strip()

    columns = [
        "station_id", "date", "temperature", "max_temperature", "min_temperature",
        "precipitation", "wind_speed", "dew_point", "sea_level_pressure", "visibility",
    ]
    ordered = [c for c in columns if c in df.columns]
    output = df[ordered].copy()
    output = output.dropna(subset=["date"]).sort_values("date").reset_index(drop=True)
    output.to_csv(output_path, index=False)
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description="Preprocess NOAA GSOD raw files into a model-ready dataset.")
    parser.add_argument("--input", type=str, default="data/raw")
    parser.add_argument("--output", type=str, default="data/processed")
    args = parser.parse_args()

    input_dir = Path(args.input)
    output_dir = Path(args.output)
    output_dir.mkdir(parents=True, exist_ok=True)

    if input_dir.is_dir():
        csv_files = sorted(input_dir.glob("*.csv"))
        if not csv_files:
            raise FileNotFoundError(f"No CSV files found in {input_dir}")
        dataset = None
        for csv_file in csv_files:
            chunk = normalize_noaa_gsod(csv_file, output_dir / f"{csv_file.stem}_processed.csv")
            dataset = chunk if dataset is None else pd.concat([dataset, chunk], ignore_index=True)
        processed_path = output_dir / "sample_climate_dataset.csv"
        dataset.to_csv(processed_path, index=False)
    else:
        processed_path = output_dir / f"{input_dir.stem}_processed.csv"
        normalize_noaa_gsod(input_dir, processed_path)

    print(f"Processed dataset saved to {output_dir}")


if __name__ == "__main__":
    main()
