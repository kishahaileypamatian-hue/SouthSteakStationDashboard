import { getCsrfToken } from '../mockAuth';

export async function profileRequest(values, signal) {
  const headers = values ? { 'Content-Type': 'application/json', 'X-CSRF-Token': await getCsrfToken() } : {};
  let response;
  try {
    response = await fetch('/api/profile.php', {
      method: values ? 'POST' : 'GET', credentials: 'same-origin', headers, signal,
      ...(values ? { body: JSON.stringify(values) } : {}),
    });
  } catch (failure) {
    if (failure.name === 'AbortError') throw failure;
    throw new Error('Cannot reach the server. Check Apache and MySQL.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('The profile API returned an invalid response. Check the API path.'); }
  if (response.status === 401) window.dispatchEvent(new Event('south-steak-session-ended'));
  if (!response.ok) throw new Error(data.message || 'Unable to save your profile.');
  return data;
}
