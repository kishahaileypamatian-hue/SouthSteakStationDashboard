let csrfToken = '';
const endpoint = '/api/index.php';

async function request(action, body) {
  if (body && !csrfToken) await getSession();
  let response;
  try {
    response = await fetch(`${endpoint}?action=${encodeURIComponent(action)}`, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('Cannot reach the server. Check that Apache and MySQL are running.');
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an invalid response. Check the PHP API path.');
  }
  if (data.csrfToken) csrfToken = data.csrfToken;
  if (!response.ok) throw new Error(data.message || 'The request failed. Please try again.');
  return data;
}

export async function getSession() {
  return (await request('session')).user;
}

export async function loginAccount(email, password) {
  return (await request('login', { email, password })).user;
}

export async function registerAccount(values) {
  return request('register', values);
}

export async function logoutAccount() {
  return request('logout', {});
}

export async function changePassword(email, password, token, confirmPassword) {
  return request('reset-password', { email, password, token, confirmPassword });
}

export async function getCsrfToken() {
  await getSession();
  return csrfToken;
}
