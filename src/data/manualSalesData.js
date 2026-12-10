
import { getCsrfToken } from '../mockAuth';

export async function submitManualSales({
  action,
  date,
  entries,
  previewKey,
  confirmed = false
}) {
  const token = await getCsrfToken();

  let response;

  try {
    response = await fetch('/api/manual-sales.php', {
      method: 'POST',
      credentials: 'same-origin',

      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token
      },

      body: JSON.stringify({
        action,
        date,
        entries,
        previewKey,
        confirmed
      })
    });

  } catch {
    throw new Error(
      'Cannot reach the server. Check Apache and MySQL.'
    );
  }

  let result;

  try {
    result = await response.json();

  } catch {
    throw new Error(
      'Invalid server response. Check the PHP API.'
    );
  }

  if (response.status === 401) {
    window.dispatchEvent(
      new Event('south-steak-session-ended')
    );
  }

  if (!response.ok) {
    throw new Error(
      result.message || 'Unable to process sales.'
    );
  }

  return result;
}
