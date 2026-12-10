import { getCsrfToken } from '../mockAuth';

async function productRequest(options = {}) {
  let response;

  try {
    response = await fetch('/api/product-information.php', {
      credentials: 'same-origin',
      ...options
    });
  } catch {
    throw new Error('Unable to connect to the server.');
  }

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error('Invalid server response.');
  }

  if (response.status === 401) {
    window.dispatchEvent(
      new Event('south-steak-session-ended')
    );
  }

  if (!response.ok) {
    throw new Error(
      result.message || 'Unable to process product information.'
    );
  }

  return result;
}

export function loadProductInformation() {
  return productRequest();
}

export async function saveProductInformation(product) {
  const token = await getCsrfToken();

  return productRequest({
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': token
    },
    body: JSON.stringify(product)
  });
}