import { test, expect } from '@playwright/test';

const run = { runId: 1, model: 'seasonal_naive_7', stale: false, trainingEnd: '2026-10-03', forecastStart: '2026-10-04', forecastEnd: '2026-10-10', values: Array.from({ length: 7 }, (_, index) => ({ date: `2026-10-${String(index + 4).padStart(2, '0')}`, quantityKg: 2.25 })) };

async function installResponses(page, stock, savedRun = run) {
  await page.route('**/api/index.php?**', route => route.fulfill({ json: { user: { id: 1, name: 'Test Owner', username: 'test-owner', email: 'owner@example.test', role: 'owner' }, csrfToken: 'test-token' } }));
  await page.route('**/api/forecasts.php', route => route.fulfill({ json: { today: '2026-10-03', products: [{ product: 'ribeye', label: 'Ribeye Steak', run: savedRun }] } }));
  await page.route('**/api/inventory.php', route => route.fulfill({ json: { today: '2026-10-03', schemaReady: true, range: { start: '2026-10-01', end: '2026-10-03' }, products: [{ id: 'ribeye', label: 'Ribeye Steak' }], balances: [{ id: 'ribeye', ...stock }] } }));
}

test('Unknown inventory keeps real demand visible and blocks restock', async ({ page }) => {
  await installResponses(page, { complete: false, kg: null, count: null, reason: 'Record a physical count.' });
  await page.goto('/recommendation');
  await expect(page.getByText('15.75 kg', { exact: true })).toBeVisible();
  await expect(page.getByText('Unknown', { exact: true })).toBeVisible();
  await expect(page.getByText('Stock count needed to calculate restock quantity.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Calculate suggested restock' })).toHaveCount(0);
});

test('Verified inventory supports a dated restock scenario', async ({ page }) => {
  await installResponses(page, { complete: true, kg: 3.125, count: { id: 1, date: '2026-10-03', kg: 3.125 }, reason: 'Verified closing balance.' });
  await page.goto('/recommendation');
  for (const [label, value] of [['Supplier lead time (days)', '1'], ['Review stock every (days)', '2'], ['Safety stock (kg)', '1.5'], ['Minimum target stock (kg)', '0'], ['Supplier order increment (kg)', '2.5'], ['Confirmed arriving before next opening (kg)', '1'], ['Reserved but not yet recorded as sales (kg)', '0.5']]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Calculate suggested restock' }).click();
  await expect(page.getByText('5 kg suggested restock', { exact: true })).toBeVisible();
  await expect(page.getByText('Coverage: 2026-10-04 – 2026-10-06 (3 days)')).toBeVisible();
  await page.getByLabel('Safety stock (kg)', { exact: true }).fill('2');
  await expect(page.locator('.planning-result')).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose date range' }).click();
  await page.getByLabel('Start date').fill('2026-09-01');
  await page.getByLabel('End date').fill('2026-09-30');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByText('Unavailable', { exact: true })).toBeVisible();
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('Historical forecasts are dated and do not produce current restock', async ({ page }) => {
  const historical = { ...run, trainingEnd: '2025-12-31', forecastStart: '2026-01-01', forecastEnd: '2026-01-07', values: run.values.map((value, index) => ({ ...value, date: `2026-01-0${index + 1}` })) };
  await installResponses(page, { complete: true, kg: 3.125, count: { id: 1, date: '2026-10-03', kg: 3.125 } }, historical);
  await page.goto('/recommendation');
  await expect(page.getByText('Historical forecast', { exact: true })).toBeVisible();
  await expect(page.getByText('Full forecast: 2026-01-01 – 2026-01-07')).toBeVisible();
  await expect(page.getByText(/Current forecast needed/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Calculate suggested restock' })).toHaveCount(0);
});
