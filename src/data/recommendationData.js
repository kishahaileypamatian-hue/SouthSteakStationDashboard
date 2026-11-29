import { loadForecasts } from './forecastData';
import { loadLatestStocksData } from './stocksData';

export async function loadRecommendationData(
  signal,
  product = 'all'
) {
  const [forecasts, inventory] = await Promise.allSettled([
    loadForecasts(signal),
    loadLatestStocksData(null, signal, product),
  ]);

  if (signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  return {
    forecasts:
      forecasts.status === 'fulfilled'
        ? forecasts.value
        : null,

    inventory:
      inventory.status === 'fulfilled'
        ? inventory.value
        : null,

    errors: [forecasts, inventory]
      .filter(result => result.status === 'rejected')
      .map(result => result.reason.message),
  };
}

export function forecastRange(data) {
  const runs = data?.forecasts?.products.map(item => item.run).filter(Boolean) || [];
  if (!runs.length) return { start: data?.forecasts?.today || data?.inventory?.today || '', end: data?.forecasts?.today || data?.inventory?.today || '' };
  return { start: runs.map(run => run.forecastStart).sort()[0], end: runs.map(run => run.forecastEnd).sort().at(-1) };
}

export function forecastDemand(run, range) {
  const values = (run?.values || []).filter(value => value.date >= range.start && value.date <= range.end);
  return { days: values.length, kg: values.length ? values.reduce((sum, value) => sum + value.quantityKg, 0) : null };
}

function nextDate(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function quantity(value, label, positive = false) {
  if (typeof value !== 'string' || !/^\d{1,8}(?:\.\d{1,3})?$/.test(value)) throw new Error(`Enter ${label} in kg, with up to three decimal places. Enter 0 when none applies.`);
  const grams = Math.round(Number(value) * 1000);
  if (positive && grams === 0) throw new Error(`${label} must be greater than zero.`);
  return grams;
}

export function replenishmentReadiness(run, stock, asOf) {
  if (!stock?.complete || stock.kg === null || !Number.isFinite(stock.kg)) return stock?.count ? `Stock records are incomplete. ${stock.reason}` : 'Stock count needed to calculate restock quantity.';
  if (stock.kg < 0) return 'Verify the negative stock balance before calculating restock quantity.';
  if (!run) return 'Generate a forecast on the Dashboard first.';
  if (run.stale) return 'Sales have changed since this forecast. Generate a new forecast on the Dashboard.';
  if (!asOf || run.trainingEnd > asOf) return 'The forecast and stock dates do not match the planning date.';
  if (run.forecastEnd <= asOf || run.forecastStart > nextDate(asOf, 1)) return 'Current forecast needed. Import recent sales and generate a forecast covering the days after the stock date.';
  return '';
}

export function calculateReplenishment(run, stock, asOf, inputs) {
  const reason = replenishmentReadiness(run, stock, asOf);
  if (reason) return { ready: false, reason };
  try {
    if (!/^\d{1,3}$/.test(inputs.leadDays || '') || !/^\d{1,3}$/.test(inputs.reviewDays || '')) throw new Error('Enter supplier lead time and review period as whole days.');
    const lead = Number(inputs.leadDays);
    const review = Number(inputs.reviewDays);
    if (review < 1 || lead > 365 || review > 365) throw new Error('Lead time must be 0–365 days and review period 1–365 days.');
    const safety = quantity(inputs.safetyKg, 'safety stock');
    const minimum = quantity(inputs.minimumKg, 'minimum target stock');
    const increment = quantity(inputs.incrementKg, 'supplier order increment', true);
    const incoming = quantity(inputs.incomingKg, 'confirmed incoming stock');
    const reserved = quantity(inputs.reservedKg, 'reserved stock');
    const capacity = inputs.capacityKg === '' || inputs.capacityKg === undefined ? null : quantity(inputs.capacityKg, 'storage capacity', true);
    const values = new Map();
    for (const value of run.values || []) {
      if (!Number.isFinite(value.quantityKg) || value.quantityKg < 0 || values.has(value.date)) throw new Error('The saved forecast has invalid or duplicate daily values. Generate a new forecast.');
      values.set(value.date, Math.round(value.quantityKg * 1000));
    }
    let demand = 0;
    let leadDemand = 0;
    for (let day = 1; day <= lead + review; day++) {
      const date = nextDate(asOf, day);
      if (!values.has(date)) throw new Error(`Forecast does not cover ${date}. The lead time plus review period needs ${lead + review} forecast days; generate a forecast with sufficient coverage before calculating.`);
      demand += values.get(date);
      if (day <= lead) leadDemand += values.get(date);
    }
    const onHand = Math.round(stock.kg * 1000);
    const target = Math.max(minimum, demand + safety);
    const position = onHand + incoming - reserved;
    const order = Math.ceil(Math.max(0, target - position) / increment) * increment;
    if (capacity !== null && onHand + incoming + order > capacity) throw new Error('This plan exceeds the entered storage capacity. Review the inputs or arrange split deliveries; no order quantity has been approved.');
    return { ready: true, warning: position < leadDemand ? 'Stock may run out before the new order arrives. Review earlier delivery or a split delivery with the supplier.' : '', coverageStart: nextDate(asOf, 1), coverageEnd: nextDate(asOf, lead + review), days: lead + review, demandKg: demand / 1000, targetKg: target / 1000, positionKg: position / 1000, orderKg: order / 1000, safetyKg: safety / 1000, incrementKg: increment / 1000 };
  } catch (failure) {
    return { ready: false, reason: failure.message };
  }
}
