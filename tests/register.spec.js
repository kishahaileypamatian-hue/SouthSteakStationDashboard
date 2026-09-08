import { test, expect } from '@playwright/test';

async function fillAccount(page, overrides = {}) {
  const values = { Name: 'Alex Guest', Username: 'alex', Email: 'alex@example.com', Password: 'Steak123!', 'Confirm Password': 'Steak123!', ...overrides };
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value);
}

test('registration validation, toggles, duplicate handling, and login with a new account', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/login');
  await page.getByRole('button', { name: 'CREATE ACCOUNT' }).click();
  await expect(page).toHaveURL(/\/create-account$/);
  await page.getByRole('button', { name: 'REGISTER', exact: true }).click();
  await expect(page.locator('.field-error')).toHaveCount(5);
  await fillAccount(page, { Email: 'invalid', 'Confirm Password': 'different' });
  await page.getByRole('button', { name: 'REGISTER', exact: true }).click();
  await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  for (const label of ['Password', 'Confirm Password']) {
    await page.getByRole('button', { name: `Show ${label.toLowerCase()}`, exact: true }).click();
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: `Hide ${label.toLowerCase()}`, exact: true }).click();
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('type', 'password');
  }
  await fillAccount(page, { Email: 'demo@southsteak.com' });
  await page.getByRole('button', { name: 'REGISTER', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CREATING ACCOUNT' })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('email already exists');
  await fillAccount(page, { Username: 'demo' });
  await page.getByRole('button', { name: 'REGISTER', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('username is already taken');
  await fillAccount(page);
  await page.getByRole('button', { name: 'REGISTER', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Account created!');
  await page.getByRole('link', { name: 'LOG IN', exact: true }).first().click();
  await page.getByLabel('Email', { exact: true }).fill('alex@example.com');
  await page.getByLabel('Password', { exact: true }).fill('Steak123!');
  await page.getByRole('button', { name: 'LOGIN', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(errors).toEqual([]);
});

for (const width of [320, 375, 768, 1030]) {
  test(`registration fits ${width}px and links back to login`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/create-account');
    await expect(page.getByRole('heading', { name: 'ACCOUNT CREATION' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 1030) await page.screenshot({ path: 'test-results/registration-desktop.png', fullPage: true });
    await page.getByRole('link', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}
