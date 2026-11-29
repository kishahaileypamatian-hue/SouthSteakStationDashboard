import { getCsrfToken } from '../mockAuth';

async function feedbackRequest(endpoint, options = {}) {
  let response;
  try { response = await fetch(endpoint, { credentials: 'same-origin', ...options }); }
  catch (failure) {
    if (failure.name === 'AbortError') throw failure;
    throw new Error('Cannot reach the feedback server. Check Apache and MySQL. Retry an unchanged save after checking the records.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('The feedback API returned an invalid response. Check PHP upload limits and the server log.'); }
  if (response.status === 401) window.dispatchEvent(new Event('south-steak-session-ended'));
  if (!response.ok) throw new Error(data.message || 'Feedback request failed.');
  return data;
}

export function loadSentiments(filters, signal) {
  return feedbackRequest(`/api/feedback.php?${new URLSearchParams(filters)}`, { signal });
}

export async function importFeedback(file, platform, action, previewKey = '', confirmed = false) {
  const csrf = await getCsrfToken();
  const body = new FormData();
  body.append('file', file);
  body.append('platform', platform);
  body.append('action', action);
  body.append('previewKey', previewKey);
  body.append('confirm', confirmed ? 'yes' : 'no');
  return feedbackRequest('/api/import-feedback.php', { method: 'POST', headers: { 'X-CSRF-Token': csrf }, body });
}

export async function reviewFeedback(values) {
  const csrf = await getCsrfToken();
  return feedbackRequest('/api/feedback.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(values) });
}
