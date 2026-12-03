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
// Order-Up-To Inventory Model
// DEFENSE: CUMULATIVE FORECASTED DEMAND
// Formula: D_H = sum(y_hat_t), from t = 1 to H.
// D_H = total expected demand within the selected period.
// y_hat_t = forecasted sales quantity for an individual day.
// Adds saved daily forecasts within the selected date range.
// Only the selected forecasting model feeds replenishment.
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
  
  // Order-Up-To Inventory Model
// DEFENSE: INVENTORY UNIT CONVERSION
// Grams = kilograms * 1000.
// Uses integer grams for replenishment arithmetic.
// Helps avoid floating-point rounding issues.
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
// Order-Up-To Inventory Model
// DEFENSE: PRESCRIPTIVE ANALYTICS - ORDER UP TO INVENTORY MODEL
// General forecast-based replenishment equations:
//
// H = L + R
// D_H = sum of daily forecast demand over H days
// T = max(M, D_H + SS)
// IP = I + O - V
// Q = c * ceil(max(0, T - IP) / c)
//
// H = total coverage period.
// L = supplier lead time.
// R = review period.
// D_H = cumulative forecast demand.
// M = minimum target stock.
// SS = safety stock.
// T = target inventory level.
// I = available on-hand inventory.
// O = confirmed incoming stock.
// V = reserved stock.
// IP = inventory position.
// c = supplier order increment.
// Q = recommended replenishment quantity.
//
// With current planning defaults:
// Q = ceil(max(0, D_H + SS - I)).
//
// This is an adapted Order-Up-To policy, not EOQ.
// It recommends quantities rather than optimizing order costs.
export function calculateReplenishment(run, stock, asOf, inputs) {
  const reason = replenishmentReadiness(run, stock, asOf);
  if (reason) return { ready: false, reason };
  try {
    if (!/^\d{1,3}$/.test(inputs.leadDays || '') || !/^\d{1,3}$/.test(inputs.reviewDays || '')) throw new Error('Enter supplier lead time and review period as whole days.');
    
// Order-Up-To Inventory Model
// DEFENSE: ORDER UP TO - MODEL PARAMETERS
// Lead time = days before supplier delivery.
// Review period = selected inventory coverage.
// Safety stock = optional additional inventory buffer.
// Minimum stock = minimum desired target inventory.
// Increment = supplier's order quantity increment.
// Incoming = confirmed stock arriving.
// Reserved = stock already allocated.
// Capacity = optional maximum storage quantity.
// Quantities are converted from kg to integer grams.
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
      
// Order-Up-To Inventory Model
// DEFENSE: INVENTORY UNIT CONVERSION
// Grams = kilograms * 1000.
// Calculations use integer grams internally.
// Reduces floating-point rounding issues.
// Final inventory recommendations are converted back to kg.      
      values.set(value.date, Math.round(value.quantityKg * 1000));
    }
    let demand = 0;
    let leadDemand = 0;
// Order-Up-To Inventory Model
// DEFENSE: ORDER UP TO - PROTECTION PERIOD
// Formula: H = lead time + review period.
// Accumulates predicted demand over the protection period.
// Requires saved forecasts covering every requested day.
// Does not extrapolate beyond available forecast dates.
    for (let day = 1; day <= lead + review; day++) {
      const date = nextDate(asOf, day);
      if (!values.has(date)) throw new Error(`Forecast does not cover ${date}. The lead time plus review period needs ${lead + review} forecast days; generate a forecast with sufficient coverage before calculating.`);
// Order-Up-To Inventory Model
// DEFENSE: PRESCRIPTIVE - CUMULATIVE DEMAND COMPUTATION
// Formula: D_H = y_hat_1 + y_hat_2 + ... + y_hat_H.
// Adds the expected demand for each covered forecast date.
// Cumulative demand is measured internally in grams.
      demand += values.get(date);
      if (day <= lead) leadDemand += values.get(date);
    }
    const onHand = Math.round(stock.kg * 1000);
// Order-Up-To Inventory Model
// DEFENSE: ORDER UP TO - TARGET STOCK COMPUTATION
// Formula: T = max(M, D_H + SS).
// M = minimum target stock.
// D_H = cumulative forecast demand.
// SS = safety stock.
// Chooses the larger of minimum stock or demand plus buffer.
// With M = 0, target = forecast demand + safety stock.    
    const target = Math.max(minimum, demand + safety);

// DEFENSE: INVENTORY POSITION COMPUTATION
// Formula: IP = I + O - V.
// I = available on-hand inventory.
// O = confirmed incoming inventory.
// V = reserved inventory.
// Default incoming and reserved quantities are zero.
// Therefore, the default inventory position equals on-hand stock.
    const position = onHand + incoming - reserved;
// Order-Up-To Inventory Model
// DEFENSE: FINAL RECOMMENDED REPLENISHMENT EQUATION
// Formula: Q = c * ceil(max(0, T - IP) / c).
// Q = recommended replenishment quantity.
// T = target inventory.
// IP = inventory position.
// c = supplier order increment.
//
// max(0, T-IP) prevents negative order quantities.
// Math.ceil rounds upward to the supplier order increment.
//
// Default simplified equation:
// Q = ceil(max(0, D_H + SS - I)).
//
// Actual example from the presented Ribeye forecast:
// Q = ceil(max(0, 325.257 + 0 - 64))
// Q = ceil(261.257)
// Q = 262 kg.
    const order = Math.ceil(Math.max(0, target - position) / increment) * increment;

// DEFENSE: STORAGE CAPACITY CONSTRAINT
// Required constraint: I + O + Q <= C.
// I = current inventory.
// O = incoming inventory.
// Q = recommended replenishment.
// C = storage capacity.
// Rejects recommendations that exceed entered capacity.
// This is a validation constraint, not cost optimization.
    if (capacity !== null && onHand + incoming + order > capacity) throw new Error('This plan exceeds the entered storage capacity. Review the inputs or arrange split deliveries; no order quantity has been approved.');
    return { ready: true, warning: position < leadDemand ? 'Stock may run out before the new order arrives. Review earlier delivery or a split delivery with the supplier.' : '', coverageStart: nextDate(asOf, 1), coverageEnd: nextDate(asOf, lead + review), days: lead + review, demandKg: demand / 1000, targetKg: target / 1000, positionKg: position / 1000, orderKg: order / 1000, safetyKg: safety / 1000, incrementKg: increment / 1000 };
  } catch (failure) {
    return { ready: false, reason: failure.message };
  }
}
