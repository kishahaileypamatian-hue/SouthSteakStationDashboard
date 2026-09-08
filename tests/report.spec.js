import { test, expect } from '@playwright/test';

test('report filters, date validation, refresh and logout', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1017, height: 574 });
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('demo@southsteak.com');
  await page.getByLabel('Password', { exact: true }).fill('Steak123!');
  await page.getByRole('button', { name: 'LOGIN', exact: true }).click();
  await expect(page.locator('canvas')).toHaveCount(3);
  await expect(page.locator('.doughnut-center strong')).toHaveText('₱ 15.5K');
  await page.screenshot({ path: 'test-results/weekly-report.png' });
  await page.getByLabel('Product', { exact: true }).selectOption('ribeye');
  await expect(page.locator('.doughnut-center strong')).toHaveText('₱ 10.7K');
  await expect(page.locator('.share-legend')).toContainText('100.0%');
  await page.getByRole('button', { name: 'Choose date range' }).click();
  await page.getByLabel('Start date').fill('2026-05-18');
  await page.getByLabel('End date').fill('2026-05-01');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByRole('alert')).toContainText('End date must be');
  await page.getByLabel('End date').fill('2026-05-18');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.locator('.doughnut-center strong')).toHaveText('₱ 1.5K');
  await page.getByRole('button', { name: 'Choose date range' }).click();
  await page.getByLabel('Start date').fill('2027-01-01');
  await page.getByLabel('End date').fill('2027-01-02');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByText('No data for this date range.', { exact: true })).toHaveCount(3);
  await page.getByRole('button', { name: 'Refresh report' }).click();
  await expect(page.getByRole('button', { name: 'Refresh report' })).toBeDisabled();
  await expect(page.locator('.doughnut-center strong')).toHaveText('₱ 15.5K');
  await expect(page.getByLabel('Product', { exact: true })).toHaveValue('all');
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole('heading', { name: 'Weekly Report', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});
