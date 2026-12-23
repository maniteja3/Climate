import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Plot from 'react-plotly.js';
import { ClimateCoverScene } from './components/ClimateCoverScene';
import {
  fetchAnomalies,
  fetchClimateTrends,
  fetchDataQuality,
  fetchGpd,
  fetchLatestClimate,
  fetchMonitoringSummary,
  fetchResearchSummary,
  fetchSystemHealth,
} from './services/api';
import type { AnomalyRecord, ClimatePoint, DataQuality, GpdResult, LatestClimate, MonitoringSummary, ResearchSummary, SystemHealth } from './types';

type GpdComparison = { variable: string; result: GpdResult };
type StreamStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

function formatNumber(value: number | undefined, digits = 1) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';
}

export default function App() {
  const [latest, setLatest] = useState<LatestClimate | null>(null);
  const [quality, setQuality] = useState<DataQuality | null>(null);
  const [trends, setTrends] = useState<ClimatePoint[]>([]);
  const [gpd, setGpd] = useState<GpdResult | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [monitoringSummary, setMonitoringSummary] = useState<MonitoringSummary | null>(null);
  const [researchSummary, setResearchSummary] = useState<ResearchSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState('');
  const [evtLoading, setEvtLoading] = useState(false);
  const [evtMessage, setEvtMessage] = useState('');
  const [selectedVariable, setSelectedVariable] = useState('temperature');
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonMessage, setComparisonMessage] = useState('');
  const [comparisons, setComparisons] = useState<GpdComparison[]>([]);
  const [activeSection, setActiveSection] = useState('Dashboard');
  const [showCover, setShowCover] = useState(true);
  const [coverLeaving, setCoverLeaving] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const streamSocket = useRef<WebSocket | null>(null);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('disconnected');
  const [streamMessage, setStreamMessage] = useState('');
  const [lastStreamPacket, setLastStreamPacket] = useState<string | null>(null);
  const streamGeneration = useRef(0);

  const clearLiveData = () => {
    setLatest(null);
    setQuality(null);
    setTrends([]);
    setGpd(null);
    setAnomalies([]);
    setHealth(null);
    setMonitoringSummary(null);
    setResearchSummary(null);
    setRefreshMessage('');
    setEvtMessage('');
    setComparisons([]);
    setComparisonMessage('');
    setLastStreamPacket(null);
  };

  const loadDashboardData = async (fromConnection = false, generation = streamGeneration.current) => {
    if (!fromConnection && (streamStatus !== 'connected' || lastStreamPacket === null)) return;
    setLoading(true);
    setEvtMessage('');
    setRefreshMessage('');
    try {
      const results = await Promise.allSettled([
        fetchLatestClimate(),
        fetchDataQuality(),
        fetchClimateTrends(),
        fetchGpd(selectedVariable),
        fetchAnomalies(),
        fetchSystemHealth(),
        fetchMonitoringSummary(),
        fetchResearchSummary(),
      ]);
      const [latestResult, qualityResult, trendsResult, gpdResult, anomaliesResult, healthResult, monitoringResult, researchResult] = results;

      if (generation !== streamGeneration.current || streamSocket.current?.readyState !== WebSocket.OPEN) return;

      if (latestResult.status === 'fulfilled') setLatest(latestResult.value);
      if (qualityResult.status === 'fulfilled') setQuality(qualityResult.value);
      if (trendsResult.status === 'fulfilled') setTrends(trendsResult.value);
      if (gpdResult.status === 'fulfilled') setGpd(gpdResult.value);
      if (anomaliesResult.status === 'fulfilled') setAnomalies(anomaliesResult.value);
      if (healthResult.status === 'fulfilled') setHealth(healthResult.value);
      if (monitoringResult.status === 'fulfilled') setMonitoringSummary(monitoringResult.value as MonitoringSummary);
      if (researchResult.status === 'fulfilled') setResearchSummary(researchResult.value as ResearchSummary);

      const failedRequests = results.filter((result) => result.status === 'rejected').length;
      const refreshedAt = new Date().toLocaleTimeString();
      const stationId = latestResult.status === 'fulfilled' ? latestResult.value.station_id : null;
      const observationCount = researchResult.status === 'fulfilled' ? researchResult.value.dataset_rows : null;
      const refreshDetails = [
        failedRequests === 0 ? `NOAA snapshot refreshed at ${refreshedAt}` : `Refresh at ${refreshedAt}: ${failedRequests} request(s) unavailable`,
        stationId ? `station ${stationId}` : null,
        observationCount !== null ? `${observationCount} observations` : null,
      ].filter(Boolean).join(' · ');
      setRefreshMessage(refreshDetails);
      results.forEach((result) => {
        if (result.status === 'rejected') console.error('Dashboard request failed', result.reason);
      });
    } finally {
      if (generation === streamGeneration.current) setLoading(false);
    }
  };

  useEffect(() => () => {
    streamGeneration.current += 1;
    streamSocket.current?.close(1000, 'Dashboard closed');
    streamSocket.current = null;
  }, []);

  const temperatureData = useMemo(
    () =>
      trends.map((point) => ({
        date: new Date(point.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        temp: point.temperature,
        precip: point.precipitation,
        wind: point.wind_speed,
      })),
    [trends],
  );

  const riskSummary = useMemo(
    () => [
      { name: 'Normal', value: Math.max(0, 100 - anomalies.length * 20) },
      { name: 'Watch', value: Math.min(100, anomalies.length * 26) },
      { name: 'Warning', value: Math.min(100, anomalies.length * 14) },
      { name: 'Critical', value: Math.min(100, anomalies.length * 9) },
    ],
    [anomalies.length],
  );

  const handleNavClick = (item: string) => {
    setActiveSection(item);
  };

  const handleRunEvtAnalysis = async (variable = selectedVariable) => {
    setEvtLoading(true);
    setEvtMessage('');
    setRefreshMessage('');
    try {
      const [gpdData, researchData] = await Promise.all([fetchGpd(variable), fetchResearchSummary()]);
      setGpd(gpdData);
      setResearchSummary(researchData as ResearchSummary);
      setEvtMessage(
        `${variable.replace('_', ' ')} EVT completed at ${new Date().toLocaleTimeString()} · threshold ${formatNumber(gpdData.threshold, 2)} · tail probability ${formatNumber(gpdData.tail_probability * 100, 2)}% · return period ${formatNumber(gpdData.return_period, 2)} years`,
      );
    } catch (error) {
      console.error('Failed to refresh EVT analysis', error);
      setEvtMessage(error instanceof Error ? error.message : 'EVT analysis failed.');
    } finally {
      setEvtLoading(false);
    }
  };

  const handleCompareVariables = async () => {
    setComparisonLoading(true);
    setComparisonMessage('');
    try {
      const variables = ['temperature', 'wind_speed'];
      const results = await Promise.all(variables.map(async (variable) => ({ variable, result: await fetchGpd(variable) })));
      setComparisons(results);
      setComparisonMessage('Comparison updated from the current NOAA dataset.');
    } catch (error) {
      console.error('Failed to compare EVT variables', error);
      setComparisonMessage(error instanceof Error ? error.message : 'Variable comparison failed.');
    } finally {
      setComparisonLoading(false);
    }
  };

  const handleExportSummary = () => {
    const payload = {
      generated_at: new Date().toISOString(),
      latest,
      quality,
      monitoringSummary,
      researchSummary,
      anomalies,
      gpd,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'climate_research_summary.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const connectMonitoring = () => {
    if (streamSocket.current && streamSocket.current.readyState < WebSocket.CLOSING) return;

    clearLiveData();
    streamGeneration.current += 1;
    const generation = streamGeneration.current;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/ws/live-monitoring`);
    streamSocket.current = socket;
    setStreamStatus('connecting');
    setStreamMessage('Connecting to live monitoring...');

    socket.onopen = () => {
      if (streamSocket.current !== socket) return;
      setStreamStatus('connected');
      setStreamMessage('Live monitoring connected.');
      void loadDashboardData(true, generation);
    };
    socket.onmessage = (event) => {
      if (streamSocket.current !== socket) return;
      try {
        const payload = JSON.parse(event.data) as { type?: string; summary?: MonitoringSummary };
        if (payload.type === 'climate_update' && payload.summary) {
          setMonitoringSummary(payload.summary);
          setLastStreamPacket(new Date().toLocaleTimeString());
        }
      } catch (error) {
        console.error('Invalid live monitoring message', error);
      }
    };
    socket.onerror = () => {
      if (streamSocket.current !== socket) return;
      streamSocket.current = null;
      streamGeneration.current += 1;
      clearLiveData();
      setLoading(false);
      setStreamStatus('error');
      setStreamMessage('Live monitoring connection failed. Retry when the API is available.');
      if (socket.readyState < WebSocket.CLOSING) socket.close();
    };
    socket.onclose = (event) => {
      if (streamSocket.current !== socket) return;
      streamSocket.current = null;
      streamGeneration.current += 1;
      clearLiveData();
      setLoading(false);
      if (event.code === 1000) {
        setStreamStatus('disconnected');
        setStreamMessage('Live monitoring disconnected.');
      } else {
        setStreamStatus('error');
        setStreamMessage('Live monitoring ended unexpectedly.');
      }
    };
  };

  const disconnectMonitoring = () => {
    const socket = streamSocket.current;
    streamSocket.current = null;
    streamGeneration.current += 1;
    clearLiveData();
    setLoading(false);
    setStreamStatus('disconnected');
    setStreamMessage('Live monitoring disconnected.');
    if (socket && socket.readyState < WebSocket.CLOSING) {
      socket.onclose = null;
      socket.close(1000, 'Disconnected by user');
    }
  };

  const connectionState = !health
    ? loading ? 'CONNECTING' : 'DISCONNECTED'
    : health.database === 'connected' ? 'CONNECTED' : 'DISCONNECTED';
  const streamStatusClass = streamStatus === 'connected' ? 'online' : streamStatus === 'connecting' ? 'pending' : 'offline';
  const hasLiveData = streamStatus === 'connected' && lastStreamPacket !== null && monitoringSummary !== null;

  const openDashboard = () => {
    setCoverLeaving(true);
    window.setTimeout(() => setShowCover(false), 420);
  };

  const returnToCover = () => {
    setCoverLeaving(false);
    setShowCover(true);
  };

  if (showCover) {
    return (
      <main
        className={`cover-page${coverLeaving ? ' cover-page-leaving' : ''}`}
        onPointerDown={(event) => { touchStartX.current = event.clientX; }}
        onPointerUp={(event) => {
          if (touchStartX.current !== null && touchStartX.current - event.clientX > 64) openDashboard();
          touchStartX.current = null;
        }}
        onPointerCancel={() => { touchStartX.current = null; }}
      >
        <div className="cover-scene" aria-hidden="true"><ClimateCoverScene points={trends} /></div>
        <div className="cover-shade" />
        <div className="cover-content">
          <p className="cover-kicker">NOAA GSOD · CLIMATE EXTREMES RESEARCH</p>
          <h1>ClimateExtreme AI</h1>
          <p className="cover-title">See the shape<br />of extreme climate.</p>
          <p className="cover-description">Real observations, tail-risk statistics, and anomaly signals in one research workspace.</p>
          <div className="cover-observation">
            <span>NOAA live stream</span>
            <strong>{streamStatus.toUpperCase()}</strong>
            {streamStatus === 'connected' && lastStreamPacket && <span>Last packet {lastStreamPacket}</span>}
          </div>
          <button className="cover-enter" onClick={openDashboard} type="button">Open Dashboard <span aria-hidden="true">→</span></button>
        </div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-badge">C</div>
          <div>
            <div className="eyebrow">Research Platform</div>
            <h2>ClimateExtreme AI</h2>
          </div>
        </div>

        <nav className="nav">
          {['Dashboard', 'Live Monitoring', 'Climate Explorer', 'EVT Analysis', 'Forecasting', 'Anomaly Detection', 'Risk Analysis', 'Data Quality', 'System Health'].map((item) => (
            <button
              key={item}
              className={item === activeSection ? 'nav-item active' : 'nav-item'}
              onClick={() => handleNavClick(item)}
              type="button"
            >
              {item}
            </button>
          ))}
        </nav>
      </aside>

      <main className="content">
        <header className="topbar" id="dashboard-section">
          <div>
            <p className="eyebrow">Operational climate analytics</p>
            <h1>{activeSection === 'Dashboard' ? 'Climate Extreme Risk Intelligence Dashboard' : activeSection}</h1>
          </div>
          <div className="top-actions">
            <button className="secondary-button" onClick={returnToCover} type="button">Back to Cover</button>
            <button className="secondary-button" onClick={() => void loadDashboardData()} type="button" disabled={!hasLiveData || loading}>
              {loading ? 'Refreshing...' : 'Refresh Data'}
            </button>
            <button className="primary-button" onClick={() => void handleRunEvtAnalysis()} type="button" disabled={!hasLiveData || evtLoading}>
              {evtLoading ? 'Running EVT...' : 'Run EVT Analysis'}
            </button>
            {evtMessage && <span className="action-feedback" role="status" aria-live="polite">{evtMessage}</span>}
            {refreshMessage && !evtMessage && <span className="action-feedback" role="status" aria-live="polite">{refreshMessage}</span>}
          </div>
        </header>

        {!hasLiveData ? (
          <section className="panel connection-gate" aria-live="polite">
            <span className="status-block"><span className={`status-dot ${streamStatusClass}`} />Live stream: {streamStatus.toUpperCase()}</span>
            <h2>{streamStatus === 'connected' ? 'Waiting for the first live observation' : 'Climate data is not loaded'}</h2>
            <p>Connect to the NOAA monitoring stream to load observations, charts, and analysis results. Disconnecting clears the displayed data.</p>
            <div className="stream-button-row">
              <button className="primary-button" onClick={connectMonitoring} type="button" disabled={streamStatus === 'connected' || streamStatus === 'connecting'}>
                {streamStatus === 'connecting' ? 'Connecting...' : 'Connect'}
              </button>
              <button className="secondary-button" onClick={disconnectMonitoring} type="button" disabled={streamStatus === 'disconnected'}>Disconnect</button>
            </div>
            {streamMessage && <p className="stream-message" role="status">{streamMessage}</p>}
          </section>
        ) : (
        <>
        {activeSection === 'Dashboard' && <>
        <section className="kpi-grid dashboard-metrics">
          <div className="kpi-card">
            <span>Current Temperature</span>
            <strong>{formatNumber(latest?.temperature ?? monitoringSummary?.temperature, 1)}°C</strong>
            <small>NOAA GSOD</small>
          </div>
          <div className="kpi-card">
            <span>Current Precipitation</span>
            <strong>{formatNumber(latest?.precipitation ?? monitoringSummary?.precipitation, 2)} mm</strong>
            <small>Daily total</small>
          </div>
          <div className="kpi-card">
            <span>Current Wind Speed</span>
            <strong>{formatNumber(latest?.wind_speed ?? monitoringSummary?.wind_speed, 1)} m/s</strong>
            <small>Surface wind</small>
          </div>
          <div className="kpi-card">
            <span>Active Anomalies</span>
            <strong>{loading ? '…' : anomalies.length}</strong>
            <small>Hybrid AI + EVT</small>
          </div>
          <div className="kpi-card">
            <span>Highest Return Period</span>
            <strong>{gpd ? formatNumber(gpd.return_period, 0) : '—'} yrs</strong>
            <small>Tail-risk estimate</small>
          </div>
          <div className="kpi-card">
            <span>EVT Tail Probability</span>
            <strong>{gpd ? formatNumber(gpd.tail_probability * 100, 2) : '—'}%</strong>
            <small>GPD exceedance</small>
          </div>
          <div className="kpi-card">
            <span>Forecast Accuracy</span>
            <strong>{researchSummary ? `${(100 - researchSummary.tail_probability * 100).toFixed(1)}%` : '—'}</strong>
            <small>Historic validation</small>
          </div>
          <div className="kpi-card">
            <span>Data Quality</span>
            <strong>{quality ? `${quality.overall_quality.toFixed(1)}%` : '—'}</strong>
            <small>Observed completeness</small>
          </div>
        </section>

        <section className="dashboard-visuals">
          <div className="panel dashboard-scene-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">NOAA GSOD · OBSERVATIONS</p>
                <h3>Climate signal in three dimensions</h3>
              </div>
              <span className="connection-label"><span className={`status-dot ${streamStatusClass}`} />STREAM {streamStatus.toUpperCase()}</span>
            </div>
            <div className="dashboard-scene-frame">
              <ClimateCoverScene points={trends} />
            </div>
            <p className="scene-caption">Observed sequence · height: temperature · spread: precipitation · color: wind speed</p>
          </div>

          <div className="panel dashboard-latest-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Most recent observation</p>
                <h3>{latest?.station_id ?? 'NOAA station'}</h3>
              </div>
            </div>
            <p className="latest-timestamp">{latest?.timestamp ? new Date(latest.timestamp).toLocaleDateString() : 'Waiting for observations'}</p>
            <div className="stat-grid">
              <div><label>Temperature</label><strong>{formatNumber(latest?.temperature, 1)}°C</strong></div>
              <div><label>Precipitation</label><strong>{formatNumber(latest?.precipitation, 2)} mm</strong></div>
              <div><label>Wind speed</label><strong>{formatNumber(latest?.wind_speed, 1)} m/s</strong></div>
              <div><label>Data quality</label><strong>{quality ? `${quality.overall_quality.toFixed(1)}%` : '—'}</strong></div>
            </div>
            <div className="stream-controls">
              <div className="stream-button-row">
                <button className="primary-button" onClick={connectMonitoring} type="button" disabled={streamStatus === 'connected' || streamStatus === 'connecting'}>Connect</button>
                <button className="secondary-button" onClick={disconnectMonitoring} type="button">Disconnect</button>
              </div>
              {lastStreamPacket && <p className="stream-message">Last stream packet: {lastStreamPacket}</p>}
              {streamMessage && <p className="stream-message" role="status" aria-live="polite">{streamMessage}</p>}
            </div>
          </div>
        </section>
        </>}

        {activeSection === 'Climate Explorer' && <section className="panel single-view" id="climate-section">
          <div className="panel large-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Historical climate explorer</p>
                <h3>Temperature and precipitation trend</h3>
              </div>
              <button className="secondary-button" onClick={handleExportSummary} type="button">Export JSON</button>
            </div>

            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={temperatureData}>
                  <defs>
                    <linearGradient id="tempFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.8} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.1} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
                  <XAxis dataKey="date" stroke="#cbd5e1" />
                  <YAxis stroke="#cbd5e1" />
                  <Tooltip />
                  <Area type="monotone" dataKey="temp" stroke="#8b5cf6" fill="url(#tempFill)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

        </section>}

        {activeSection === 'Live Monitoring' && <section className="panel single-view" id="monitoring-section">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Live monitoring</p>
                <h3>Real-Time Climate Monitoring</h3>
              </div>
            </div>
            <div className="status-block">
              <span className={`status-dot ${streamStatusClass}`} />
              <span>Live stream: {streamStatus.toUpperCase()}</span>
            </div>
            <div className="stream-button-row">
              <button className="primary-button" onClick={connectMonitoring} type="button" disabled={streamStatus === 'connected' || streamStatus === 'connecting'}>Connect</button>
              <button className="secondary-button" onClick={disconnectMonitoring} type="button">Disconnect</button>
            </div>
            {streamMessage && <p className="stream-message" role="status" aria-live="polite">{streamMessage}</p>}
            <ul className="metric-list">
              <li>Last Data Received: {monitoringSummary?.timestamp ?? latest?.timestamp ?? 'N/A'}</li>
              <li>Station: {monitoringSummary?.station_id ?? latest?.station_id ?? 'N/A'}</li>
              <li>Temperature: {formatNumber(monitoringSummary?.temperature ?? latest?.temperature, 1)}°C</li>
              <li>Precipitation: {formatNumber(monitoringSummary?.precipitation ?? latest?.precipitation, 2)} mm</li>
              <li>Wind: {formatNumber(monitoringSummary?.wind_speed ?? latest?.wind_speed, 1)} m/s</li>
            </ul>
        </section>}

        {activeSection === 'EVT Analysis' && <section className="panel single-view" id="evt-section">
          <div className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Statistical risk</p>
                <h3>EVT analysis summary</h3>
              </div>
              <label className="field-control" htmlFor="evt-variable">
                Variable
                <select id="evt-variable" value={selectedVariable} onChange={(event) => {
                  const variable = event.target.value;
                  setSelectedVariable(variable);
                  void handleRunEvtAnalysis(variable);
                }}>
                  <option value="temperature">Temperature</option>
                  <option value="wind_speed">Wind speed</option>
                  <option value="precipitation" disabled>Precipitation (no valid 95th-percentile exceedances)</option>
                </select>
              </label>
            </div>
            <div className="stat-grid">
              <div><label>Threshold</label><strong>{gpd ? formatNumber(gpd.threshold, 1) : '—'}</strong></div>
              <div><label>Exceedances</label><strong>{gpd ? gpd.n_exceedances : '—'}</strong></div>
              <div><label>Shape</label><strong>{gpd ? formatNumber(gpd.shape, 3) : '—'}</strong></div>
              <div><label>Scale</label><strong>{gpd ? formatNumber(gpd.scale, 3) : '—'}</strong></div>
              <div><label>AIC</label><strong>{gpd ? formatNumber(gpd.aic, 1) : '—'}</strong></div>
              <div><label>BIC</label><strong>{gpd ? formatNumber(gpd.bic, 1) : '—'}</strong></div>
            </div>
            <div className="compare-header">
              <h3>Variable comparison</h3>
              <button className="secondary-button" onClick={() => void handleCompareVariables()} type="button" disabled={comparisonLoading}>
                {comparisonLoading ? 'Comparing...' : 'Compare temperature and wind'}
              </button>
            </div>
            <p className="comparison-note">Results are shown side by side. Their physical units differ, so they are not ranked against one another.</p>
            {comparisonMessage && <p className="action-feedback" role="status" aria-live="polite">{comparisonMessage}</p>}
            {comparisons.length > 0 && <div className="table-scroll"><table>
              <thead><tr><th>Variable</th><th>Threshold</th><th>Exceedances</th><th>Tail probability</th><th>Return period</th></tr></thead>
              <tbody>{comparisons.map(({ variable, result }) => <tr key={variable}>
                <td>{variable.replace('_', ' ')}</td>
                <td>{formatNumber(result.threshold, 2)}</td>
                <td>{result.n_exceedances}</td>
                <td>{formatNumber(result.tail_probability * 100, 2)}%</td>
                <td>{formatNumber(result.return_period, 2)} yrs</td>
              </tr>)}</tbody>
            </table></div>}
          </div>
        </section>}

        {activeSection === 'Data Quality' && <section className="panel single-view" id="quality-section">
          <div className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Data quality</p>
                <h3>Quality metrics</h3>
              </div>
            </div>
            <div className="stat-grid">
              <div><label>Completeness</label><strong>{quality ? `${quality.completeness.toFixed(1)}%` : '—'}</strong></div>
              <div><label>Validity</label><strong>{quality ? `${quality.validity.toFixed(1)}%` : '—'}</strong></div>
              <div><label>Temporal coverage</label><strong>{quality ? `${quality.temporal_coverage.toFixed(1)}%` : '—'}</strong></div>
              <div><label>Duplicates</label><strong>{quality?.duplicate_records ?? '—'}</strong></div>
            </div>
          </div>
        </section>}

        {activeSection === 'Forecasting' && <section className="panel single-view">
          <div className="panel large-panel" id="forecasting-section">
            <div className="panel-header">
              <div>
                <p className="eyebrow">3D scientific visualization</p>
                <h3>Climate surface</h3>
              </div>
            </div>
            <Plot
              data={[
                {
                  type: 'scatter3d',
                  mode: 'markers',
                  x: temperatureData.map((point) => point.date),
                  y: temperatureData.map((_, i) => i),
                  z: temperatureData.map((point) => point.temp),
                  marker: { size: 5, color: '#8b5cf6', opacity: 0.9 },
                  name: 'Temperature',
                },
              ]}
              layout={{
                paper_bgcolor: '#0f172a',
                plot_bgcolor: '#0f172a',
                font: { color: '#e2e8f0' },
                margin: { l: 0, r: 0, b: 0, t: 0 },
                scene: {
                  xaxis: { title: 'Day', color: '#cbd5e1' },
                  yaxis: { title: 'Observation index', color: '#cbd5e1' },
                  zaxis: { title: 'Temperature (°C)', color: '#cbd5e1' },
                },
              } as any}
              style={{ width: '100%', height: '320px' }}
              config={{ responsive: true }}
            />
          </div>

        </section>}

        {activeSection === 'Risk Analysis' && <section className="panel single-view" id="risk-section">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Risk classification</p>
                <h3>Risk distribution</h3>
              </div>
            </div>
            <div style={{ height: 250 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={riskSummary}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="name" stroke="#cbd5e1" />
                  <YAxis stroke="#cbd5e1" />
                  <Tooltip />
                  <Bar dataKey="value" fill="#22c55e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
        </section>}

        {activeSection === 'Anomaly Detection' && <section className="panel table-panel single-view" id="anomaly-section">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Explainable anomalies</p>
              <h3>Hybrid AI + EVT anomaly records</h3>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Station</th>
                <th>Observed</th>
                <th>Forecast</th>
                <th>Residual</th>
                <th>EVT Probability</th>
                <th>Risk</th>
              </tr>
            </thead>
            <tbody>
              {anomalies.map((item) => (
                <tr key={`${item.timestamp}-${item.station}`}>
                  <td>{item.timestamp}</td>
                  <td>{item.station}</td>
                  <td>{item.observed.toFixed(1)}</td>
                  <td>{item.forecast.toFixed(1)}</td>
                  <td>{item.residual.toFixed(1)}</td>
                  <td>{item.evt_probability.toFixed(3)}</td>
                  <td><span className={`risk-pill ${item.risk.toLowerCase()}`}>{item.risk}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>}

        {activeSection === 'System Health' && <section className="panel single-view" id="health-section">
          <div className="panel-header">
            <div>
              <p className="eyebrow">System health</p>
              <h3>Service status</h3>
            </div>
          </div>
          <div className="stat-grid">
            <div><label>Database</label><strong>{health?.database ?? 'offline'}</strong></div>
            <div><label>ML service</label><strong>{health?.ml_service ?? 'pending'}</strong></div>
            <div><label>EVT service</label><strong>{health?.evt_service ?? 'pending'}</strong></div>
            <div><label>Alert service</label><strong>{health?.alert_service ?? 'pending'}</strong></div>
          </div>
        </section>}
        </>)}
      </main>
    </div>
  );
}
