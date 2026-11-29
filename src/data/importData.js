import { getCsrfToken } from '../mockAuth';

async function importRequest(options = {}) {
  let response;
  try {
    response = await fetch('/api/import-sales.php', { credentials: 'same-origin', ...options });
  } catch {
    throw new Error('Cannot reach the server. Check Apache and MySQL.');
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The server returned an invalid response. Check the PHP API and upload limits.');
  }
  if (response.status === 401) window.dispatchEvent(new Event('south-steak-session-ended'));
  if (!response.ok) {
    const error = new Error(result.message || 'The import request failed.');
    error.details = result.errors || [];
    throw error;
  }
  return result;
}

export function loadImportSettings() {
  return importRequest();
}

export async function uploadSales({
  file,
  product,
  year,
  action,
  previewKey,
  acknowledgeIssues,
acknowledgeMonthly,
acknowledgeCorrection = false,
importType = 'new'
}) {  const token = await getCsrfToken();
  const body = new FormData();
  body.append('file', file);
  body.append('product', product);
  body.append('year', year);
  body.append('action', action);
  body.append('importType', importType);
  
  if (previewKey) body.append('previewKey', previewKey);
  if (acknowledgeIssues) body.append('acknowledgeIssues', 'yes');
  if (acknowledgeMonthly) body.append('acknowledgeMonthly', 'yes');
  if (acknowledgeCorrection) body.append('acknowledgeCorrection', 'yes');
  return importRequest({ method: 'POST', headers: { 'X-CSRF-Token': token }, body });
}


async function priceRequest(options = {}) {
  let response;

  try {
    response = await fetch('/api/product-prices.php', {
      credentials: 'same-origin',
      ...options
    });
  } catch {
    throw new Error('Cannot reach the server. Check Apache and MySQL.');
  }

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }

  if (response.status === 401) {
    window.dispatchEvent(new Event('south-steak-session-ended'));
  }

  if (!response.ok) {
    throw new Error(result.message || 'The price request failed.');
  }

  return result;
}

export function loadProductPrices() {
  return priceRequest();
}

export async function saveProductPrice({ product, price, effectiveDate }) {
  const token = await getCsrfToken();

  const body = new URLSearchParams();
  body.append('product', product);
  body.append('price', price);
  body.append('effectiveDate', effectiveDate);

  return priceRequest({
    method: 'POST',
    headers: {
      'X-CSRF-Token': token,
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
    },
    body
  });
}
