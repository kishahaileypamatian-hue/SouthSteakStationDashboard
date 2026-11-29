export async function loadDashboardData(product = 'all', range = {}, signal) {
  const query = new URLSearchParams({ product });
  if (range.start && range.end) {
    query.set('start', range.start);
    query.set('end', range.end);
  }
  let response;
  try {
    response = await fetch(`/api/reports.php?${query}`, { credentials: 'same-origin', signal });
  } catch (failure) {
    if (failure.name === 'AbortError') throw failure;
    throw new Error('Cannot reach the server. Check Apache and MySQL.');
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The report API returned an invalid response. Check the API path.');
  }
  if (response.status === 401) {
    window.dispatchEvent(new Event('south-steak-session-ended'));
  }
  if (!response.ok) throw new Error(result.message || 'Unable to load the sales report.');
  return result;
}

export const dateLabel = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-PH', {
  month: 'short', day: 'numeric', year: '2-digit', timeZone: 'UTC',
});
