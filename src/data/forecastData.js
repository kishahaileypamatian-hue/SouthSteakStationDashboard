import { getCsrfToken } from '../mockAuth';

async function forecastRequest(options = {}) {
  let response;
  try {
    response = await fetch('/api/forecasts.php', { credentials: 'same-origin', ...options });
  } catch (failure) {
    if (failure.name === 'AbortError') throw failure;
    throw new Error('Cannot reach the forecasting server. Check Apache and MySQL.');
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The forecast API returned an invalid response. Check the PHP files and server log.');
  }
  if (response.status === 401) window.dispatchEvent(new Event('south-steak-session-ended'));
  if (!response.ok) throw new Error(data.message || 'The forecast could not be loaded.');
  return data;
}

export function loadForecasts(signal) {
  return forecastRequest({ signal });
}

export async function generateForecasts(product) {
  const csrfToken = await getCsrfToken();
  return forecastRequest({ method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ product }) });
}

export function forecastDisplayRange(runs) {
  if (!runs.length) return null;
  const end = runs.map(run => run.forecastEnd).sort().at(-1);
  const firstTrainingEnd = runs.map(run => run.trainingEnd).sort()[0];
  const start = new Date(`${firstTrainingEnd}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 27);
  return { start: start.toISOString().slice(0, 10), end };
}
