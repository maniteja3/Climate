# ClimateExtreme AI - Project Documentation

## 1. Purpose and scope

ClimateExtreme AI is a research dashboard and API for exploring daily climate observations, estimating upper-tail behavior with Extreme Value Theory (EVT), and viewing derived monitoring indicators. The repository combines NOAA Global Summary of the Day (GSOD) CSV data, a Python/FastAPI service, and a React dashboard.

This guide documents the behavior implemented in the repository as it exists today. It distinguishes working features from scaffolding and known scientific/data limitations; several items named in the README or implementation plan are not yet implemented as production workflows.

## 2. Architecture

```mermaid
flowchart LR
  subgraph DataPreparation[Data preparation]
    NOAA[NOAA NCEI GSOD CSV] --> Raw[data/raw]
    Raw --> Prep[scripts/preprocess_dataset.py]
    Prep --> Processed[data/processed/sample_climate_dataset.csv]
  end

  subgraph Runtime[Local or Compose runtime]
    Browser[React dashboard] -->|REST /api| Vite[Vite dev server proxy]
    Browser -->|WebSocket /ws| Vite
    Vite --> FastAPI[FastAPI backend]
    FastAPI --> CSV[Processed CSV]
    FastAPI --> EVT[ SciPy EVT and anomaly services]
    FastAPI --> LSTM[PyTorch LSTM training endpoint]
    SQLAlchemy[SQLAlchemy session and models] -. scaffold, not used by current routes .-> Postgres[(PostgreSQL)]
  end
```

The normal UI data path is file-backed: FastAPI reads `data/processed/sample_climate_dataset.csv`. The PostgreSQL service and SQLAlchemy schema exist in the repository, but the API routes do not currently read or write observations through that database. The WebSocket repeatedly summarizes the same processed file; it does not ingest new NOAA data.

## 3. Repository map

| Path | Responsibility |
| --- | --- |
| `backend/app/main.py` | FastAPI app, CSV loader, summary builders, REST endpoints, WebSocket endpoint. |
| `backend/app/config/settings.py` | Environment-backed settings via Pydantic Settings. |
| `backend/app/services/data_quality.py` | CSV loading and completeness, validity, time-span, and duplicate metrics. |
| `backend/app/services/evt_engine.py` | SciPy GPD/GEV fits and return-level helper functions. |
| `backend/app/services/anomaly_engine.py` | Residual/tail-probability anomaly score and risk bands. |
| `backend/app/services/forecasting.py` | Sequence creation, small PyTorch LSTM, train/validation metrics. |
| `backend/app/database/` | SQLAlchemy base, engine/session, and ORM model definitions; not wired into current routes. |
| `backend/app/api/routes/monitoring.py` | A standalone router definition; it is not included by `main.py`. |
| `backend/tests/test_climate_pipeline.py` | Data, EVT, API, GPD-null-threshold, and comparator tests. |
| `frontend/src/App.tsx` | Single-page cover/dashboard UI, views, controls, live-stream lifecycle. |
| `frontend/src/components/ClimateCoverScene.tsx` | Three.js 3D climate trace or disconnected-cover globe. |
| `frontend/src/services/api.ts` | Axios REST calls to FastAPI. |
| `frontend/src/types/index.ts` | Frontend data contracts. |
| `frontend/src/index.css` | Dashboard, cover, responsive layout, and interaction styling. |
| `frontend/vite.config.ts` | Vite configuration and `/api` plus `/ws` proxies. |
| `scripts/download_dataset.py` | Download one NOAA station/year CSV. |
| `scripts/preprocess_dataset.py` | Rename/parse NOAA fields and create processed CSV files. |
| `data/raw/` | Checked-in source GSOD CSV. |
| `data/processed/` | Normalized CSV copies consumed by tests and API. |
| `docs/implementation_plan.md` | Historical implementation plan; contains planned capabilities, not a guarantee that each exists. |
| `.github/workflows/ci.yml` | Backend tests and frontend production build on GitHub Actions. |
| `docker-compose.yml` | PostgreSQL, backend, and Vite frontend development services. |

## 4. Dataset and provenance

### 4.1 Source

The downloader uses NOAA/NCEI's GSOD annual station CSV endpoint:

```text
https://www.ncei.noaa.gov/data/global-summary-of-the-day/access/{year}/{station_id}.csv
```

The checked-in station is `01001099999`, named `JAN MAYEN NOR NAVY, NO`, at approximately latitude `70.9333333`, longitude `-8.6666667`, elevation `9 m`. Its checked-in data covers `2024-01-01` through `2024-12-31`.

### 4.2 Checked-in files

| File | Rows | Contents |
| --- | ---: | --- |
| `data/raw/01001099999.csv` | 355 | NOAA source fields such as `STATION`, `DATE`, `TEMP`, `DEWP`, `SLP`, `VISIB`, `WDSP`, `MAX`, `MIN`, `PRCP`, and NOAA attribute/quality fields. |
| `data/processed/01001099999_processed.csv` | 355 | Normalized station/date/temperature/precipitation/wind/dew point/pressure/visibility columns. |
| `data/processed/sample_climate_dataset.csv` | 355 | Same normalized dataset as the station processed file; this is the file hard-coded by `backend/app/main.py`. |

The two processed CSVs currently have identical content. There are 355 rows and no duplicate dates, but 2024 has 366 calendar days, so 11 calendar dates are absent. The station ID in the raw file is a zero-padded string; pandas infers it as an integer during preprocessing, so the processed files and API report `1001099999` (without the leading zero).

### 4.3 Fields and data caveats

The preprocessor renames source columns; it does not convert physical units, filter NOAA sentinel values, interpret the source attribute columns, impute missing observations, or resample missing dates. GSOD source conventions include temperature/dew point in Fahrenheit, precipitation in inches, wind speed in knots, sea-level pressure in millibars, and visibility in miles. The frontend labels some displayed values as Celsius and m/s, but no conversion is performed by the current preprocessing/API path. Treat those UI labels and derived magnitudes as needing unit correction before scientific interpretation.

The CSV has no blank cells in its normalized columns, but that does not mean every numeric field is a valid observation. For example, the processed precipitation column contains 20 values equal to `99.99`, and visibility contains six `999.9` values. These NOAA sentinels remain numeric and are counted as valid/non-missing by the current data-quality calculation. The precipitation 95th percentile is `99.99`, leaving no observations strictly above that threshold; consequently, precipitation EVT is disabled in the UI.

The data directory has no separate metadata files at present. The file is one station-year, not a multi-station, multi-decade climate record. The WebSocket sends summaries computed from this same static CSV; it is not a live NOAA feed.

## 5. Data pipeline

### 5.1 Download

```powershell
python scripts\download_dataset.py --year 2024 --station 01001099999 --output-dir data\raw
```

The CLI options are `--year`, `--station`, and `--output-dir`. The downloader saves to `<station_id>.csv`; the year is part of the URL but not the destination filename. Downloading multiple years for the same station into one directory overwrites the same file unless it is moved/renamed between downloads.

### 5.2 Preprocess

```powershell
python scripts\preprocess_dataset.py --input data\raw --output data\processed
```

For a directory input, the script preprocesses each `*.csv` to `<stem>_processed.csv` and concatenates the chunks into `sample_climate_dataset.csv`. For a single-file input, it writes only `<input-stem>_processed.csv`. Because the API always reads `sample_climate_dataset.csv`, use directory mode or explicitly place the desired combined dataset at that path.

The normalization map includes station/date, mean/max/min temperature, precipitation, wind speed, dew point, sea-level pressure, and visibility. Date values are parsed, numeric columns are coerced with invalid text becoming null, rows without dates are removed, and output rows are sorted by date.

## 6. Statistical and model methods

### 6.1 Data quality

`calculate_data_quality` uses whichever of these columns exist: temperature, precipitation, wind speed, dew point, and sea-level pressure.

- Completeness = non-null selected cells / total selected cells.
- Validity = cells that convert to numeric / total selected cells.
- Temporal coverage is 100% if the date column has a valid minimum and maximum; it does not measure the fraction of expected daily records present.
- Duplicate count is based on duplicate `date` values (or `timestamp` if there is no date column).
- Overall quality = `0.5 * completeness + 0.3 * validity + 0.2 * temporal_coverage`, clipped to 0–100.

Because sentinel values are retained and numeric, completeness and validity can overstate data quality. The current temporal-coverage calculation also does not detect the 11 missing calendar days in the checked-in leap-year dataset.

### 6.2 Generalized Pareto Distribution (GPD / peaks over threshold)

`fit_gpd` drops values that cannot be parsed numerically, chooses the 95th percentile when no threshold is supplied, and constructs exceedances:

$$y_i = x_i - u \quad \text{for } x_i > u$$

SciPy's `scipy.stats.genpareto.fit` estimates shape, location, and scale. The response includes threshold, exceedance count/ratio, parameters, log-likelihood, AIC, BIC, tail probability, and a return-period-like reciprocal. In the current implementation, tail probability is `genpareto.sf(1.0, ...)`, and the reported period is `1 / max(tail_probability, 1e-9)`. This is survival probability at an exceedance value of 1 in the variable's input units; it is not calibrated to a yearly occurrence rate or an annual return period.

The current AIC/BIC formulas use `k = 2`, while SciPy's fit returns shape, location, and scale. Review parameter counting and the free-location assumption before using these criteria for scientific model selection.

### 6.3 Generalized Extreme Value (GEV / block maxima)

`fit_gev` fits `scipy.stats.genextreme` to the supplied non-null series and requires at least 10 observations. It returns shape/location/scale, a survival probability evaluated at the numeric value `1.0`, its reciprocal, and a `block_size` label. The current function does not aggregate the observations into annual or other block maxima; `block_size` is returned as metadata rather than used in the fit. Therefore this endpoint is not yet a conventional block-maxima return-level analysis.

Helper functions for GPD and GEV return levels exist in `evt_engine.py`, but they are not currently exposed as API routes.

### 6.4 Hybrid anomaly score

`detect_hybrid_anomaly` computes residual and normalized residual magnitude:

$$r = x_{obs} - x_{forecast}, \qquad z = \frac{|r|}{\max(\sigma_r, 10^{-9})}$$

It clips tail probability to `[0,1]`, then calculates:

$$s = \min\left(1, 0.6\frac{z}{10} + 0.4p_{tail}\right)$$

Risk categories are `Normal` below `0.35`, `Watch` from `0.35`, `Warning` from `0.60`, and `Critical` from `0.85`. In the monitoring summary, forecast is simply the previous row's temperature and residual scale is the standard deviation of the whole temperature series. This is a transparent prototype score, not a calibrated probability of an extreme event.

Important distinction: `GET /api/anomalies` currently returns five rows built with fixed forecast multipliers, EVT probability, return period, score, and `Warning` risk values. Those rows are illustrative and are not generated by `detect_hybrid_anomaly`. `POST /api/anomalies/detect` does call the hybrid scoring service for the latest series values.

### 6.5 LSTM forecasting

`forecasting.py` contains a single-layer PyTorch LSTM (`hidden_size=32`) followed by a linear output layer. `create_sequences` constructs sliding windows; `train_lstm_forecast` uses an ordered 80/20 train/validation split, Adam with learning rate `0.01`, and mean squared error. It reports train/validation MAE and RMSE. The `/api/models/train/lstm` endpoint invokes training synchronously and returns metrics; it does not save a model artifact or expose a forecast prediction endpoint. No random seed, scaling pipeline, or separate test set is configured.

The model-comparison endpoint may train an LSTM on request when the dataset is long enough. It also returns EVT and hybrid scores with different units/meanings. The API now sets `leader` to null and explains that these scores are not directly rankable. The dashboard's `Forecast Accuracy` card currently computes `100 - tail_probability * 100`; that is not an LSTM accuracy metric and should not be interpreted as one.

## 7. Backend API

The FastAPI application is defined in `backend/app/main.py`, titled `ClimateExtremeAI API`, version `0.1.0`. All REST handlers read the fixed processed CSV unless otherwise noted.

| Method and path | Behavior |
| --- | --- |
| `GET /` | Service name and online status. |
| `GET /api/stations` | Unique station IDs; station names are a generic label. |
| `GET /api/climate/latest` | Latest date's station ID, timestamp, temperature, precipitation, wind speed, and pressure. |
| `GET /api/climate/trends` | Up to the last 30 rows with date, temperature, precipitation, and wind speed. |
| `GET /api/data-quality` | Completeness, validity, temporal coverage, duplicate count, and weighted overall score. |
| `GET /api/anomalies` | Last five records with fixed illustrative anomaly values; not a real anomaly scan. |
| `POST /api/evt/gpd` | Fits GPD. JSON accepts `variable` and optional `threshold`; null/missing threshold uses q95. |
| `POST /api/evt/gev` | Fits GEV. JSON accepts `variable` and a `block_size` label. |
| `POST /api/models/train/lstm` | Trains an LSTM synchronously. JSON accepts `variable`, `seq_length`, and `epochs`. |
| `POST /api/anomalies/detect` | Computes one hybrid score from the latest two values and supplied/default tail probability. |
| `GET /api/system/health` | Reports database as connected when the processed CSV exists; other service labels are static. |
| `GET /api/monitoring/summary` | Latest observation, GPD-derived tail values, hybrid score, and data quality. |
| `GET /api/research/summary` | Dataset count/station/date, temperature mean/std, EVT period/probability, risk, and quality. |
| `GET /api/research/model-comparison` | Runs the comparator builder and can train LSTM; no overall leader due incomparable metrics. |
| `GET /api/research/model-comparators` | Alias of the model-comparison endpoint. |
| `WS /ws/live-monitoring` | Accepts a WebSocket and repeatedly sends `climate_update` summaries from the static CSV. |

The WebSocket payload shape is `{ "type": "climate_update", "summary": {...}, "beat": ... }`. The sleep interval is clamped to 1–10 seconds; with the default configured interval of 15 minutes, it is capped at 10 seconds. Each cycle reloads/recomputes from the same CSV rather than polling NOAA.

`backend/app/api/routes/monitoring.py` defines `/api/health`, but `main.py` does not include that router, so it is not registered in the running application. The active health endpoint is `/api/system/health`.

## 8. User interface and interactions

The frontend is a React single-page application mounted by `src/main.tsx`. The initial view is a cover; **Open Dashboard** and left-swipe enter the dashboard. The cover displays a Three.js scene: a wireframe globe when disconnected and an observation trace when climate points are loaded. **Back to Cover** returns to the cover without automatically closing an open stream.

The persistent navigation contains nine views: Dashboard, Live Monitoring, Climate Explorer, EVT Analysis, Forecasting, Anomaly Detection, Risk Analysis, Data Quality, and System Health. Only the selected view is rendered. The dashboard's manual **Connect** opens `/ws/live-monitoring`; after the first stream packet the UI fetches its REST snapshot. **Disconnect** closes the socket and clears the displayed live data. Refresh and analysis controls remain disabled until live data is available.

| View/control | Current behavior |
| --- | --- |
| Dashboard | NOAA KPIs, latest observation panel, live-stream state, and Three.js 3D plot. Plot axes encode observation order/date, precipitation, and temperature; color encodes wind speed. |
| Live Monitoring | WebSocket Connect/Disconnect controls and latest summary. |
| Climate Explorer | Recharts temperature area chart; Export JSON downloads the current frontend state. |
| EVT Analysis | Select Temperature or Wind speed; changing variable runs GPD immediately. Precipitation is disabled because this dataset's q95 has no strict exceedances. Side-by-side comparison fits temperature and wind speed; values are not ranked against each other. |
| Forecasting | Plotly 3D scatter of observed temperatures over the last available dates. It is a visualization of observations, not forecast output. |
| Anomaly Detection | Table sourced from the current `/api/anomalies` implementation, which uses fixed illustrative fields. |
| Risk Analysis | Recharts bars are calculated from anomaly count by simple front-end formulas; they are not observed risk frequencies. |
| Data Quality | Displays the backend quality metrics described above. |
| System Health | Displays `/api/system/health`; database status is file-existence-based, not a PostgreSQL connection check. |

UI connection terminology: the green/gray stream indicator describes the browser WebSocket session. It is separate from the backend's `database` field, which currently means the CSV path exists.

## 9. Technology inventory

### Backend and science

| Technology | Use/status |
| --- | --- |
| Python | Backend, preprocessing, download utilities, and tests. Local/CI environment uses Python 3.13; backend Dockerfile currently starts from Python 3.11. |
| FastAPI | REST and WebSocket application. |
| Uvicorn / Gunicorn | Local ASGI server and Compose backend command. |
| Pandas / NumPy | CSV loading, coercion, sequence arrays, summaries, and quality metrics. |
| SciPy | GPD and GEV distributions/fitting. |
| PyTorch | LSTM definition and training. |
| Pydantic Settings / python-dotenv | Environment-based settings and `.env` parsing. |
| SQLAlchemy / Psycopg 3 | Database engine/session and schema scaffold; not used by current endpoint data flow. |
| pytest / HTTPX | Backend test client and tests. |
| scikit-learn, joblib, websocket-client | Listed in backend requirements but not imported by current application source. |

### Frontend

| Technology | Use/status |
| --- | --- |
| React 18 / TypeScript | Single-page UI and typed state/data contracts. |
| Vite | Development server, production build, and `/api`/`/ws` proxies. |
| Axios | REST requests. |
| Recharts | Temperature area chart and risk bar chart. |
| Plotly.js / react-plotly.js | 3D observed-temperature scatter plot in Forecasting view. |
| Three.js | Cover globe and dashboard climate trace rendered with WebGL. |
| CSS | Hand-authored responsive styles, including depth hover and reduced-motion behavior. |
| react-router-dom | Listed in `package.json` but no router is currently used; view switching is React state. |

Tailwind CSS is named in the older README but is not configured or listed as a frontend dependency. A Transformer training implementation is also mentioned in older project text but no Transformer source file/script is present.

### Declared backend packages

These are the constraints from `backend/requirements.txt`; unconstrained upper bounds below are intentionally shown as declared.

| Package | Declared version | Role/status |
| --- | --- | --- |
| `fastapi` | `>=0.111.0,<1.0.0` | REST/WebSocket framework. |
| `uvicorn[standard]` | `>=0.30.1,<1.0.0` | ASGI server. |
| `gunicorn` | `>=22.0.0,<24.0.0` | Compose production-style process manager command. |
| `sqlalchemy` | `>=2.0.32,<3.0.0` | ORM/session scaffold. |
| `psycopg[binary]` | `>=3.2.1,<4.0.0` | PostgreSQL driver for the SQLAlchemy scaffold. |
| `pydantic` | `>=2.8.2,<3.0.0` | Data/config validation dependency. |
| `pydantic-settings` | `>=2.3.4,<3.0.0` | Environment settings. |
| `numpy` | `>=2.0.0` | Numeric arrays and metrics. |
| `pandas` | `>=2.2.0` | CSV/data-frame handling. |
| `scipy` | `>=1.14.0` | Probability distributions and EVT fitting. |
| `scikit-learn` | `>=1.4.0` | Listed; not imported by current backend source. |
| `torch` | `>=2.5.0` | LSTM forecasting implementation. |
| `joblib` | `>=1.4.0` | Listed; not imported by current backend source. |
| `pytest` | `>=8.3.2` | Test runner. |
| `httpx` | `>=0.27.0` | FastAPI test client transport. |
| `python-dotenv` | `>=1.0.1` | `.env` support. |
| `websocket-client` | `>=1.8.0` | Listed; backend uses FastAPI's WebSocket API and frontend browser WebSocket instead. |

### Declared frontend packages

| Package | Declared version | Role/status |
| --- | --- | --- |
| `react`, `react-dom` | `^18.3.1` | UI/runtime. |
| `typescript` | `^5.5.4` | Type checking and compilation. |
| `vite` | `^5.4.10` | Dev server, build, and proxy. |
| `@vitejs/plugin-react` | `^4.3.4` | React integration for Vite. |
| `axios` | `^1.7.9` | REST client. |
| `recharts` | `^2.15.0` | Area and bar charts. |
| `plotly.js-dist-min` | `^4.1.1` | Plotly distribution. |
| `react-plotly.js` | `^2.6.0` | React Plotly wrapper. |
| `three` | `^0.186.1` | WebGL 3D climate scenes. |
| `@types/react` | `^18.3.12` | React types. |
| `@types/react-dom` | `^18.3.1` | React DOM types. |
| `@types/react-plotly.js` | `^2.0.0` | Plotly React types. |
| `@types/three` | `^0.186.0` | Three.js types. |
| `react-router-dom` | `^6.28.0` | Installed but not used; section navigation is component state, not URL routing. |

### Infrastructure and automation

- Docker Compose defines PostgreSQL 16, the FastAPI backend, and a Node 20 Vite frontend.
- The frontend container runs the Vite development server, not a production static web server.
- GitHub Actions runs the backend pytest file and frontend production build on pushes/PRs to `main`, plus manual dispatch. It does not build/test containers or deploy.
- Docker was unavailable in the local development environment during earlier validation; Compose runtime behavior has not been verified here.

## 10. Database and persistence status

SQLAlchemy models define `stations`, `climate_observations`, `data_ingestion_logs`, `evt_models`, `forecast_models`, `anomaly_results`, `alerts`, and `system_health`. `database/session.py` creates a PostgreSQL engine when the configured URL begins with `postgresql`, otherwise a local SQLite engine. No current API route injects `get_db`, queries these tables, creates the schema, or persists results. There are no Alembic migration files or `load_initial_data.py` script in this repository. PostgreSQL is therefore infrastructure scaffolding, not the source of the dashboard's current data.

## 11. Configuration

Copy `.env.example` to `.env` for local configuration and replace development credentials. `.env` is excluded by `.gitignore`; do not commit secrets.

| Variable | Purpose/current note |
| --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose PostgreSQL initialization. |
| `DATABASE_URL` | SQLAlchemy connection string; current data endpoints do not query through it. Compose constructs an internal URL using host `postgres`. |
| `API_HOST`, `API_PORT` | Documented backend bind settings; current Uvicorn/Gunicorn commands bind explicitly. |
| `FRONTEND_URL`, `ALLOWED_ORIGINS` | Frontend/CORS settings; allowed origins are comma-separated. Vite proxy avoids browser CORS in local development. |
| `VITE_API_URL` | Optional frontend API base; empty means same-origin Vite proxy. |
| `API_PROXY_TARGET` | Vite proxy target; defaults to `http://127.0.0.1:8000`, set to `http://backend:8000` in Compose. |
| `LIVE_INGESTION_INTERVAL_MINUTES` | WebSocket delay source, clamped to a maximum 10-second sleep; does not schedule NOAA ingestion. |
| `NOAA_DATA_DIR`, `DATA_DIR`, `MODEL_DIR`, `LOG_LEVEL` | Declared configuration values; current data loader uses a fixed path and these values are not used by its file selection. |

## 12. Local setup and execution (PowerShell)

Prerequisites: Python 3.13 and Node.js 20. Run dependency installation from the repository root:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r backend\requirements.txt
Set-Location frontend
npm ci
Set-Location ..
```

Start the backend in terminal 1 from the repository root:

```powershell
$env:PYTHONPATH = "$PWD\backend"
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Start the frontend in terminal 2:

```powershell
Set-Location frontend
npm run dev -- --host 0.0.0.0
```

Open `http://localhost:5173/`. The Vite proxy forwards `/api` and `/ws` to `http://127.0.0.1:8000`. Use the dashboard Connect button to load data. A port-in-use error usually means a service is already bound; verify the existing health endpoint before starting a duplicate.

## 13. Tests and validation

Backend regression tests:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests/test_climate_pipeline.py -q
```

Frontend TypeScript and production build:

```powershell
Set-Location frontend
npm run build
```

The current tests cover dataset loading, quality metrics, GPD/GEV fitting, latest/health endpoints, monitoring/research summaries, null-threshold GPD requests, and the no-overall-leader comparator contract. The frontend build validates TypeScript/Vite compilation. CI runs these same backend tests and the frontend build. Tests do not currently validate PostgreSQL persistence, container health, data downloads, true anomaly accuracy, or a trained forecasting artifact.

## 14. Known limitations and research cautions

1. The active dataset is one station for one year, with 355 rows; it is insufficient for broad climate generalization or stable long-period return estimates.
2. NOAA sentinel values and source units are not normalized; some frontend units are mislabeled. Correct units and mask sentinels before scientific interpretation.
3. The backend's live stream republishes a static CSV summary; no scheduled or continuous NOAA ingestion is implemented.
4. PostgreSQL/SQLAlchemy schema is not integrated with current API persistence, and health status does not verify a database connection.
5. GPD/GEV probability and return-period calculations use a survival value at numeric `1.0` and are not annualized/calibrated return periods.
6. GEV is fit to the raw series rather than aggregated block maxima.
7. The anomaly list and risk distribution include illustrative fixed/formula-driven outputs; they are not a validated operational alert detector.
8. The Forecast Accuracy KPI is currently derived from EVT tail probability, not measured forecast accuracy.
9. The LSTM runs synchronously, has no persisted model artifact, and has no prediction endpoint. No Transformer implementation is present.
10. The model comparator intentionally does not select a winner because its reported metrics have different meanings and scales.
11. Compose currently runs the Vite development server and uses a Python 3.11 backend image, while local/CI validation uses Python 3.13. Container execution needs separate validation.

These points are not claims that the platform is unusable; they define which outputs are suitable for interface demonstration versus scientific conclusions and what work is required for research-grade deployment.