# Implementation plan

## Phase 1 — Project scaffold
- Create monorepo structure for backend, frontend, data, docs, scripts.
- Add environment files and Docker Compose wiring.

## Phase 2 — Database and data ingestion
- Define SQLAlchemy models and database session layer.
- Add NOAA GSOD downloader and schema validation.
- Store raw observations and ingestion logs.

## Phase 3 — Preprocessing and quality
- Validate timestamps, handle missing values, and aggregate station features.
- Compute data quality metrics and produce processed datasets.

## Phase 4 — EVT engine
- Implement GPD, GEV, return-period calculations, and diagnostics.
- Add threshold sensitivity and hypothesis testing.

## Phase 5 — Forecasting engines
- Build time-series datasets and train LSTM / Transformer models.
- Save model artifacts and compute validation metrics.

## Phase 6 — Hybrid anomaly detection
- Combine residuals with EVT-tail risk and generate explainable anomalies.
- Create risk classification and alert generation.

## Phase 7 — API and live monitoring
- Add REST endpoints and WebSocket stream for live monitoring events.
- Implement health checks and logs.

## Phase 8 — React dashboard
- Create professional pages and KPI cards with real backend data.
- Add charts and 3D visualizations.

## Phase 9 — Testing and validation
- Run backend pytest and frontend build checks.
- Fix failing code and validate execution paths.

## Phase 10 — Documentation and research support
- Document methodology, data source metadata, and reproducible workflow.
