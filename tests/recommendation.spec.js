import { test, expect } from '@playwright/test';
import { inventoryStatus, replenishmentQuantity, selectRecommendations, loadRecommendationData, RECOMMENDATION_RANGE } from '../src/data/recommendationData';

test('recommendation calculations handle thresholds and surplus stock', () => {
  expect(replenishmentQuantity(100, 150)).toBe(0);
  expect(replenishmentQuantity(694, 271)).toBe(423);
  expect(inventoryStatus(199, 200).label).toBe('Low Stock');
  expect(inventoryStatus(200, 200)).toEqual({ label: 'In Stock', tone: 'warning' });
  expect(inventoryStatus(240, 200).tone).toBe('sufficient');
  const result = selectRecommendations(loadRecommendationData(), 'all', RECOMMENDATION_RANGE, { wagyu: 300, ribeye: 100 });
  expect(result.totalForecast).toBe(2239);
  expect(result.products[0].status.label).toBe('Low Stock');
  expect(result.products[1].status.label).toBe('In Stock');
});

test('recommendation report filters, refresh, mobile layout and logout', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1084, height: 622 });
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('demo@southsteak.com');
  await page.getByLabel('Password', { exact: true }).fill('Steak123!');
  await page.getByRole('button', { name: 'LOGIN', exact: true }).click();
  await page.getByRole('link', { name: 'Recommendation', exact: true }).click();
  await expect(page).toHaveURL(/\/recommendation$/);
  await expect(page.getByRole('link', { name: 'Recommendation', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.available-stock')).toHaveText(['271kg In Stock', '151kg In Stock']);
  await expect(page.locator('.inventory-status')).toHaveText(['In Stock', 'Low Stock']);
  await expect(page.locator('.replenishment-quantity')).toHaveText(['423kg', '1,394kg']);
  await expect(page.locator('.suggested-percentage')).toHaveText(['31% of total forecasted demand', '69% of total forecasted demand']);
  await page.screenshot({ path: 'test-results/recommendation-desktop.png' });
  await page.getByLabel('Product', { exact: true }).selectOption('wagyu');
  await expect(page.locator('.recommendation-item')).toHaveCount(3);
  await expect(page.locator('.suggested-percentage')).toContainText('100%');
  await page.getByRole('button', { name: 'Choose date range' }).click();
  await page.getByLabel('Start date').fill('2026-08-01');
  await page.getByLabel('End date').fill('2026-08-31');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.locator('.available-stock')).toHaveText(['800kg In Stock']);
  await expect(page.locator('.replenishment-quantity')).toHaveText(['0kg']);
  await expect(page.locator('.inventory-status')).toHaveClass(/sufficient/);
  await page.getByRole('button', { name: 'Choose date range' }).click();
  await page.getByLabel('Start date').fill('2027-01-01');
  await page.getByLabel('End date').fill('2027-01-31');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByText('No recommendation data in this date range.')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh recommendations' }).click();
  await expect(page.getByRole('button', { name: 'Refresh recommendations' })).toBeDisabled();
  await expect(page.locator('.replenishment-quantity')).toHaveText(['423kg', '1,394kg']);
  await expect(page.getByLabel('Product', { exact: true })).toHaveValue('all');
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const panel of await page.locator('.recommendation-section').all()) {
      expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    }
  }
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});
