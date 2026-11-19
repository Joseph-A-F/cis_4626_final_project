/**
 * @file App.tsx
 * @description Root UI view component displaying system status and verifying end-to-end connectivity.
 * 
 * Purpose:
 * Serves as the primary user interface for the foundation setup. Confirms that the Vite + React frontend
 * is functioning and actively communicating with the Express backend server via the OOP service layer.
 * 
 * How it accomplishes this:
 * 1. Maintains local React state for backend health data, loading indicator, and error messages.
 * 2. On mount (via `useEffect`), calls `healthService.checkHealth()`.
 * 3. Renders a card dashboard showing frontend status (port 5173) and backend status (port 3001, uptime, environment).
 * 4. Provides an interactive "Ping Backend Again" button to re-trigger connectivity verification on demand.
 */

import { useEffect, useState } from 'react';
import { HealthService, HealthStatus } from './services/HealthService';

const healthService = new HealthService();

export function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await healthService.checkHealth();
      setHealth(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to backend server');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  return (
    <div className="card">
      <h1>CIS 4626 Project Foundation</h1>
      <p>Basic server and client setup with OOP architecture.</p>

      <div className="status-grid">
        <div className="status-item">
          <h3>Frontend (Client)</h3>
          <span className="badge badge-online">Online (Vite + React + TS)</span>
          <p style={{ fontSize: '0.9rem', color: '#6b7280', marginTop: '0.75rem' }}>
            Port 5173
          </p>
        </div>

        <div className="status-item">
          <h3>Backend (Server)</h3>
          {loading && <span className="badge badge-loading">Connecting...</span>}
          {!loading && health && (
            <div>
              <span className="badge badge-online">Connected (HTTP 200 OK)</span>
              <p style={{ fontSize: '0.9rem', color: '#4b5563', margin: '0.5rem 0 0.25rem 0' }}>
                <strong>Environment:</strong> {health.environment}
              </p>
              <p style={{ fontSize: '0.9rem', color: '#4b5563', margin: '0.25rem 0' }}>
                <strong>Uptime:</strong> {health.uptimeSeconds}s
              </p>
              <p style={{ fontSize: '0.8rem', color: '#9ca3af', margin: '0.25rem 0' }}>
                {health.timestamp}
              </p>
            </div>
          )}
          {!loading && error && (
            <div>
              <span className="badge badge-error">Disconnected</span>
              <p style={{ fontSize: '0.85rem', color: '#dc2626', marginTop: '0.5rem' }}>
                {error}
              </p>
            </div>
          )}
        </div>
      </div>

      <button onClick={fetchHealth} disabled={loading}>
        {loading ? 'Pinging Server...' : 'Ping Backend Again'}
      </button>
    </div>
  );
}

export default App;
