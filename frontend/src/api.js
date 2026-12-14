const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

export { API_BASE };

async function handleResponse(res) {
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const message = payload?.detail || `Error de comunicación con el servidor (código ${res.status}).`;
    throw new Error(message);
  }
  return payload;
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/api/v1/health`);
  return handleResponse(res);
}

export async function fetchMocks() {
  const res = await fetch(`${API_BASE}/api/v1/mocks/examples`);
  return handleResponse(res);
}

export async function ingestTicket(body, signal) {
  const res = await fetch(`${API_BASE}/api/v1/tickets/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  return handleResponse(res);
}

export async function fetchTickets(category = 'ALL') {
  const q = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
  const res = await fetch(`${API_BASE}/api/v1/tickets${q}`);
  return handleResponse(res);
}

export async function patchManualTriage(ticketId, category) {
  const res = await fetch(`${API_BASE}/api/v1/tickets/${encodeURIComponent(ticketId)}/triage`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category }),
  });
  return handleResponse(res);
}

export async function fetchMetricsAndLogs() {
  const res = await fetch(`${API_BASE}/api/v1/metrics/logs`);
  return handleResponse(res);
}

export async function simulateFault(simulateOutage, reason) {
  const res = await fetch(`${API_BASE}/api/v1/resilience/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ simulate_outage: simulateOutage, reason }),
  });
  return handleResponse(res);
}
