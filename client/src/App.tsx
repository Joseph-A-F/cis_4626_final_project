/**
 * @file App.tsx
 * @description Root UI view component integrating the system health monitor and the
 * interactive chatbot window with multi-provider LangChain failover.
 *
 * Purpose:
 * Renders the top-level application layout, checks backend server connectivity on mount,
 * and hosts the primary `ChatWindow` workspace.
 *
 * How it accomplishes this:
 * 1. Uses `HealthService` inside an async `useEffect` (with cancellation guard) to check `/api/health`.
 * 2. Exposes a manual retry handler (`handlePingBackend`) for re-checking connectivity on demand.
 * 3. Renders explicit `if/else` helper functions for button labels, cursor styles, and status panels.
 */

import { useEffect, useState } from 'react';
import { HealthService, HealthStatus } from './services/HealthService';
import { ChatWindow } from './components/chat/ChatWindow';

const healthService = new HealthService();

/**
 * Extracts a human-readable error message from an unknown thrown value.
 */
function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}

/**
 * Root React component rendering the application header, system connectivity card, and chat panel.
 */
export function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  /**
   * Manually triggers a backend health ping when the user clicks "Ping Backend Again".
   */
  const handlePingBackend = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await healthService.checkHealth();
      setHealth(data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to connect to backend server'));
    } finally {
      setLoading(false);
    }
  };

  // Check backend health once on initial mount, guarding against state updates after unmount.
  useEffect(() => {
    let isCancelled = false;

    async function loadInitialHealth() {
      try {
        const data = await healthService.checkHealth();
        if (!isCancelled) {
          setHealth(data);
          setError(null);
        }
      } catch (err) {
        if (!isCancelled) {
          setError(extractErrorMessage(err, 'Failed to connect to backend server'));
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitialHealth();
    return () => {
      isCancelled = true;
    };
  }, []);

  /**
   * Determines the CSS cursor style for the health check retry button.
   */
  function getPingButtonCursor(): string {
    if (loading) {
      return 'not-allowed';
    }
    return 'pointer';
  }

  /**
   * Determines the label displayed on the health check retry button.
   */
  function getPingButtonLabel(): string {
    if (loading) {
      return 'Pinging Server...';
    }
    return 'Ping Backend Again';
  }

  /**
   * Renders the backend connectivity badge and environment details using explicit `if/else` branches.
   */
  function renderBackendStatus() {
    if (loading) {
      return <span className="badge badge-loading">Connecting...</span>;
    }

    if (health) {
      return (
        <div>
          <span className="badge badge-online">Connected (HTTP 200 OK)</span>
          <p style={{ fontSize: '0.85rem', color: '#4b5563', margin: '0.4rem 0 0.2rem 0' }}>
            <strong>Environment:</strong> {health.environment} | <strong>Uptime:</strong>{' '}
            {health.uptimeSeconds}s
          </p>
        </div>
      );
    }

    if (error) {
      return (
        <div>
          <span className="badge badge-error">Disconnected</span>
          <p style={{ fontSize: '0.8rem', color: '#dc2626', marginTop: '0.4rem', marginBottom: 0 }}>
            {error}
          </p>
        </div>
      );
    }

    return null;
  }

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto', padding: '1.5rem' }}>
      <header style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.8rem', color: '#111827', margin: '0 0 0.5rem 0' }}>
          Resume Builder &amp; Job Application Planner
        </h1>
        <p style={{ color: '#4b5563', margin: 0, fontSize: '0.95rem' }}>
          AI-driven resume tailoring with LangChain multi-provider failover architecture.
        </p>
      </header>

      {/* Connectivity & System Health Status */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '0.75rem',
          }}
        >
          <h2 style={{ fontSize: '1rem', margin: 0, color: '#374151' }}>System Status</h2>
          <button
            onClick={handlePingBackend}
            disabled={loading}
            style={{
              fontSize: '0.75rem',
              padding: '4px 10px',
              borderRadius: '6px',
              border: '1px solid #d1d5db',
              backgroundColor: '#f9fafb',
              cursor: getPingButtonCursor(),
            }}
          >
            {getPingButtonLabel()}
          </button>
        </div>

        <div className="status-grid">
          <div className="status-item">
            <h3>Frontend (Client)</h3>
            <span className="badge badge-online">Online (Vite + React + TS)</span>
            <p style={{ fontSize: '0.85rem', color: '#6b7280', marginTop: '0.5rem', marginBottom: 0 }}>
              Port 5173
            </p>
          </div>

          <div className="status-item">
            <h3>Backend (Server)</h3>
            {renderBackendStatus()}
          </div>
        </div>
      </div>

      {/* Chatbot Window */}
      <ChatWindow />
    </div>
  );
}

export default App;
