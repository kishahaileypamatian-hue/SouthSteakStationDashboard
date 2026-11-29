import { getCsrfToken } from '../mockAuth';

export const STOCK_PRODUCTS = [
  { id: 'ribeye', label: 'Ribeye Steak', color: '#f62e36' },
  { id: 'wagyu', label: 'Wagyu Cubes', color: '#ffaa7f' },
];

async function inventoryRequest(options = {}, range) {
  const query = range ? `?${new URLSearchParams(range)}` : '';
  let response;
  try {
    response = await fetch(`/api/inventory.php${query}`, { credentials: 'same-origin', ...options });
  } catch (failure) {
    if (failure.name === 'AbortError') throw failure;
    throw new Error('Cannot reach the inventory server. Check Apache and MySQL. If saving, retry the same entry to avoid duplicates.');
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The inventory server returned an invalid response. Check the PHP server log.');
  }
  if (response.status === 401) window.dispatchEvent(new Event('south-steak-session-ended'));
  if (!response.ok) throw new Error(data.message || 'Inventory could not be loaded.');
  return data;
}

export function loadStocksData(range, signal) {
  return inventoryRequest({ signal }, range);
}


function previousStockDate(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export async function loadLatestStocksData(
  range,
  signal,
  product = 'all'
) {
  const initial = await loadStocksData(range, signal);

  // Respect manually selected date ranges.
  if (range || !initial.schemaReady) {
    return initial;
  }

  const selected = STOCK_PRODUCTS.filter(
    item => product === 'all' || item.id === product
  );

  function isComplete(result) {
    return result.schemaReady &&
      selected.length > 0 &&
      selected.every(item =>
        result.balances?.some(stock =>
          stock.id === item.id &&
          stock.complete &&
          Number.isFinite(stock.kg) &&
          stock.kg >= 0
        )
      );
  }

  if (isComplete(initial)) {
    return initial;
  }

  // Search backward for the latest complete stock date.
  const maxLookbackDays = 31;

  for (let day = 1; day <= maxLookbackDays; day++) {
    if (signal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }

    const date = previousStockDate(initial.range.end, day);

    const candidate = await loadStocksData({
      start: date.slice(0, 7) + '-01',
      end: date
    }, signal);

    if (isComplete(candidate)) {
      return candidate;
    }
  }

  // Never invent stock quantities if no complete balance exists.
  return initial;
}

export async function recordInventory(input) {
  const csrf = await getCsrfToken();
  return inventoryRequest({ method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(input) });
}
