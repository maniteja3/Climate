# ClimateExtreme AI

ClimateExtreme AI is a research-oriented climate risk platform combining NOAA GSOD historical observations, Extreme Value Theory (EVT), deep learning forecasting, and hybrid anomaly detection. The stack uses a FastAPI backend, React + Vite dashboard, PostgreSQL, and a reproducible data pipeline.

For a source-grounded description of the implemented UI, dataset, API, statistical methods, technologies, setup, and known limitations, see the [complete project documentation](docs/PROJECT_DOCUMENTATION.md).

## Project overview

The system ingests real climate observations, validates them, models tail-risk with POT/GPD and block maxima/GEV, trains LSTM/Transformer forecasting models, computes hybrid anomaly scores, and publishes live monitoring through a WebSocket-powered dashboard.

## Research problem

Climate anomalies and extreme events require a combination of statistical tail-risk estimation and data-driven forecasting. A single model is not sufficient because temperature, precipitation, and wind extremes often arise from both forecast residuals and rare-event probability tails. This project addresses that by combining EVT and deep learning in a unified anomaly engine.

## Architecture

- Backend: FastAPI, SQLAlchemy, Pydantic, PyTorch, NumPy, Pandas, SciPy
- Frontend: React, TypeScript, Vite, Tailwind, Recharts, Plotly, Three.js
- Database: PostgreSQL
- Data: NOAA GSOD historical observations
- Monitoring: WebSocket stream and scheduler integration

## Installation

### Python environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
```

### Backend install

```powershell
cd backend
pip install -r requirements.txt
```

### Frontend install

```powershell
cd frontend
npm install
```

### PostgreSQL / Docker

```powershell
docker compose up -d postgres
```

## Dataset acquisition

The project includes a NOAA GSOD downloader and sample bundle. Use:

```powershell
python scripts\download_dataset.py --year 2024 --station 01001099999 --output data\raw\
```

## Dataset preprocessing

```powershell
python scripts\preprocess_dataset.py --input data\raw\ --output data\processed\
```

## Database setup

```powershell
cd backend
python -m alembic upgrade head
python scripts\load_initial_data.py
```

## Model training

```powershell
python scripts\train_lstm.py --station 01001099999
python scripts\train_transformer.py --station 01001099999
python scripts\fit_evt.py --variable temp
```

## Start services

Backend:

```powershell
cd backend
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Frontend:

```powershell
cd frontend
npm run dev -- --host 0.0.0.0
```

## Testing

```powershell
cd backend
pytest
```

## Docker

```powershell
docker compose up --build
```

## Research note

This project is intentionally structured for extension into an M.Tech thesis or research paper. The methodology and statistical assumptions are documented in the docs folder.
