export type ClimatePoint = {
  date: string;
  temperature: number;
  precipitation: number;
  wind_speed: number;
};

export type LatestClimate = {
  station_id: string;
  timestamp: string;
  temperature: number;
  precipitation: number;
  wind_speed: number;
  pressure: number;
};

export type DataQuality = {
  completeness: number;
  validity: number;
  temporal_coverage: number;
  duplicate_records: number;
  overall_quality: number;
};

export type GpdResult = {
  threshold: number;
  n_exceedances: number;
  exceedance_ratio: number;
  shape: number;
  scale: number;
  log_likelihood: number;
  aic: number;
  bic: number;
  tail_probability: number;
  return_period: number;
};

export type AnomalyRecord = {
  timestamp: string;
  station: string;
  variable: string;
  observed: number;
  forecast: number;
  residual: number;
  evt_probability: number;
  return_period: number;
  anomaly_score: number;
  risk: string;
};

export type SystemHealth = {
  database: string;
  ml_service: string;
  evt_service: string;
  alert_service: string;
};

export type MonitoringSummary = {
  station_id: string;
  timestamp: string | null;
  temperature: number;
  precipitation: number;
  wind_speed: number;
  risk_level: string;
  anomaly_score: number;
  tail_probability: number;
  return_period: number;
  dataset_rows: number;
  data_quality: DataQuality;
};

export type ResearchSummary = {
  dataset_rows: number;
  station_id: string;
  latest_timestamp: string;
  temperature_mean: number;
  temperature_std: number;
  return_period: number;
  tail_probability: number;
  risk_level: string;
  data_quality: DataQuality;
};
