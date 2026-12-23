from __future__ import annotations

import argparse
from pathlib import Path
from urllib import request


def download_station_csv(station_id: str, year: int, output_dir: Path) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    url = f"https://www.ncei.noaa.gov/data/global-summary-of-the-day/access/{year}/{station_id}.csv"
    destination = output_dir / f"{station_id}.csv"
    print(f"Downloading {url} -> {destination}")
    request.urlretrieve(url, destination)
    return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="Download a real GSOD station file from NOAA.")
    parser.add_argument("--year", type=int, default=2024)
    parser.add_argument("--station", type=str, default="01001099999")
    parser.add_argument("--output-dir", type=str, default="data/raw")
    args = parser.parse_args()

    output_dir = Path(args.output_dir)
    downloaded = download_station_csv(args.station, args.year, output_dir)
    print(f"Saved NOAA GSOD sample to {downloaded}")


if __name__ == "__main__":
    main()
