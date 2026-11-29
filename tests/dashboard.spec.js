import { test, expect } from '@playwright/test';

async function login(page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('demo@southsteak.com');
  await page.getByLabel('Password', { exact: true }).fill('Steak123!');
  await page.getByRole('button', { name: 'LOGIN', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('desktop dashboard shows report and sidebar navigates all protected pages', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1080, height: 631 });
  for (const path of ['/stocks', '/recommendation', '/sentiment']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('navigation')).toHaveCount(0);
  }
  await login(page);
  await expect(page.getByRole('heading', { name: 'Weekly Report', exact: true })).toBeVisible();
  await expect(page.locator('.login-card, .register-card')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'test-results/dashboard-desktop.png' });
  for (const title of ['Stocks', 'Recommendation', 'Sentiment Analysis', 'Dashboard']) {
    await page.getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${title.toLowerCase()}$`));
    await expect(page.getByRole('link', { name: title, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.sidebar-link.is-active')).toHaveCount(1);
    if (title !== 'Dashboard') await expect(page.getByRole('heading', { name: title === 'Recommendation' ? 'Recommendation Report' : title, exact: true })).toBeVisible();
  }
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Sentiment Analysis', exact: true })).toHaveAttribute('aria-current', 'page');
  expect(errors).toEqual([]);
});

for (const width of [320, 375, 600]) {
  test(`mobile menu opens, navigates, closes and signs out at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await login(page);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('link', { name: 'Stocks', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Stocks', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('button', { name: 'SIGN OUT', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}
