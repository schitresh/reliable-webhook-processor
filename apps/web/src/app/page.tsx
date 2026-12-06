'use client';

import { useEffect, useState } from 'react';

type Attempt = {
  attemptNumber: number;
  workerId: string;
  startedAt: string;
  finishedAt: string | null;
  result: string;
  error: string | null;
};

type EventSummary = {
  eventId: string;
  type: string;
  status: string;
  attemptCount: number;
  budgetAttempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  nextAttemptAt: string;
  processedOrder: { orderId: string; processedAt: string } | null;
};

type EventDetail = EventSummary & {
  payload: unknown;
  attempts: Attempt[];
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function badgeColor(status: string) {
  switch (status) {
    case 'COMPLETED':
      return '#d7f5dd';
    case 'FAILED':
      return '#f8d7da';
    case 'PROCESSING':
      return '#fff3cd';
    default:
      return '#e7eaf0';
  }
}

export default function Home() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadEvents() {
    try {
      const res = await fetch(`${API_URL}/events`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Failed to load events (${res.status})`);
      const data = await res.json();
      setEvents(data);
      setError(null);
      if (selectedId) {
        const detailRes = await fetch(`${API_URL}/events/${selectedId}`, { cache: 'no-store' });
        if (detailRes.ok) setDetail(await detailRes.json());
      }
    } catch (e: any) {
      setError(e.message ?? String(e));
    }
  }

  async function selectEvent(eventId: string) {
    setSelectedId(eventId);
    const res = await fetch(`${API_URL}/events/${eventId}`, { cache: 'no-store' });
    if (res.ok) setDetail(await res.json());
  }

  async function retry(eventId: string) {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/events/${eventId}/retry`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Retry failed (${res.status})`);
      }
      await loadEvents();
      await selectEvent(eventId);
    } catch (e: any) {
      setError(e.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
    const t = setInterval(loadEvents, 5000);
    return () => clearInterval(t);
  }, [selectedId]);

  return (
    <main>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div>
          <h1 style={{ marginBottom: 4 }}>Webhook Processor</h1>
          <p style={{ marginTop: 0, color: '#555' }}>Events, processing state, attempts, and errors.</p>
        </div>
        <button onClick={loadEvents} style={{ padding: '8px 12px' }}>Refresh</button>
      </div>

      {error && <p style={{ color: '#b00020' }}>Error: {error}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 20, alignItems: 'start' }}>
        <div style={{ background: 'white', border: '1px solid #ddd', borderRadius: 8, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ background: '#f2f2f2', textAlign: 'left' }}>
                <th style={th}>Event</th>
                <th style={th}>Type</th>
                <th style={th}>Status</th>
                <th style={th}>Attempts</th>
                <th style={th}>Last error</th>
                <th style={th}>Action</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 && (
                <tr><td style={td} colSpan={6}>No events yet.</td></tr>
              )}
              {events.map((e) => (
                <tr key={e.eventId} onClick={() => selectEvent(e.eventId)} style={{ cursor: 'pointer', background: selectedId === e.eventId ? '#f7fbff' : 'white' }}>
                  <td style={td}><code>{e.eventId}</code></td>
                  <td style={td}>{e.type}</td>
                  <td style={td}><span style={{ padding: '2px 8px', borderRadius: 999, background: badgeColor(e.status) }}>{e.status}</span></td>
                  <td style={td}>{e.attemptCount}</td>
                  <td style={td}>{e.lastError ?? '-'}</td>
                  <td style={td}>
                    {e.status === 'FAILED' && (
                      <button disabled={loading} onClick={(ev) => { ev.stopPropagation(); retry(e.eventId); }}>Retry</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ background: 'white', border: '1px solid #ddd', borderRadius: 8, padding: 16 }}>
          <h2 style={{ marginTop: 0 }}>Event detail</h2>
          {!detail && <p style={{ color: '#666' }}>Select an event to see attempts.</p>}
          {detail && (
            <>
              <p><strong>{detail.eventId}</strong> ({detail.type})</p>
              <p>Status: {detail.status} | Attempts: {detail.attemptCount} | Budget used: {detail.budgetAttempts}</p>
              {detail.processedOrder && <p>Processed order: {detail.processedOrder.orderId} at {new Date(detail.processedOrder.processedAt).toLocaleString()}</p>}
              {detail.lastError && <p style={{ color: '#b00020' }}>Last error: {detail.lastError}</p>}
              <h3>Attempts</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f2f2f2', textAlign: 'left' }}>
                    <th style={th}>#</th>
                    <th style={th}>Worker</th>
                    <th style={th}>Result</th>
                    <th style={th}>Started</th>
                    <th style={th}>Finished</th>
                    <th style={th}>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.attempts.map((a) => (
                    <tr key={`${detail.eventId}-${a.attemptNumber}`}>
                      <td style={td}>{a.attemptNumber}</td>
                      <td style={td}>{a.workerId}</td>
                      <td style={td}>{a.result}</td>
                      <td style={td}>{new Date(a.startedAt).toLocaleTimeString()}</td>
                      <td style={td}>{a.finishedAt ? new Date(a.finishedAt).toLocaleTimeString() : '-'}</td>
                      <td style={td}>{a.error ?? '-'}</td>
                    </tr>
                  ))}
                  {detail.attempts.length === 0 && <tr><td style={td} colSpan={6}>No attempts yet.</td></tr>}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

const th: React.CSSProperties = { padding: '8px 10px', borderBottom: '1px solid #ddd' };
const td: React.CSSProperties = { padding: '8px 10px', borderBottom: '1px solid #eee', verticalAlign: 'top' };
