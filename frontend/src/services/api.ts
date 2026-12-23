import axios from 'axios';
import type { AnomalyRecord, ClimatePoint, DataQuality, GpdResult, LatestClimate, SystemHealth } from '../types';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

async function getJson<T>(path: string): Promise<T> {
  const response = await axios.get<T>(`${API_BASE}${path}`);
  return response.data;
}

export async function fetchLatestClimate(): Promise<LatestClimate> {
  return getJson<LatestClimate>('/api/climate/latest');
}

export async function fetchClimateTrends(): Promise<ClimatePoint[]> {
  const response = await getJson<{ series: ClimatePoint[] }>('/api/climate/trends');
  return response.series;
}

export async function fetchDataQuality(): Promise<DataQuality> {
  return getJson<DataQuality>('/api/data-quality');
}

export async function fetchGpd(variable = 'temperature'): Promise<GpdResult> {
  return axios.post<GpdResult>(`${API_BASE}/api/evt/gpd`, { variable, threshold: null }).then((r) => r.data);
}

export async function fetchSystemHealth(): Promise<SystemHealth> {
  return getJson<SystemHealth>('/api/system/health');
}

export async function fetchMonitoringSummary(): Promise<Record<string, unknown>> {
  return getJson<Record<string, unknown>>('/api/monitoring/summary');
}

export async function fetchResearchSummary(): Promise<Record<string, unknown>> {
  return getJson<Record<string, unknown>>('/api/research/summary');
}

export async function fetchAnomalies(): Promise<AnomalyRecord[]> {
  return getJson<AnomalyRecord[]>('/api/anomalies');
}
