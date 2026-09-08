import { test, expect } from '@playwright/test';

test('password reset validates inputs, handles failure, and updates mock login', async ({ page }) => {
  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  await page.goto('/login');
  await page.getByRole('button', { name: 'FORGOT PASSWORD?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  const submit = page.getByRole('button', { name: 'CHANGE PASSWORD', exact: true });
  await submit.click();
  await expect(page.locator('.field-error')).toHaveCount(3);
  await page.getByLabel('Email', { exact: true }).fill('invalid');
  await page.getByLabel('New Password', { exact: true }).fill('NewSteak123!');
  await page.getByLabel('Re-enter New Password', { exact: true }).fill('different');
  await submit.click();
  await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  for (const label of ['New Password', 'Re-enter New Password']) {
    await page.getByRole('button', { name: `Show ${label.toLowerCase()}`, exact: true }).click();
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: `Hide ${label.toLowerCase()}`, exact: true }).click();
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('type', 'password');
  }
  await page.getByLabel('Email', { exact: true }).fill('missing@example.com');
  await page.getByLabel('Re-enter New Password', { exact: true }).fill('NewSteak123!');
  await submit.click();
  await expect(page.getByRole('button', { name: 'CHANGING PASSWORD' })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('No mock account');
  await page.getByLabel('Email', { exact: true }).fill('DEMO@southsteak.com');
  await submit.click();
  await expect(page.getByRole('status')).toContainText('Password changed!');
  await page.getByRole('link', { name: 'Back to Login' }).click();
  await page.getByLabel('Email', { exact: true }).fill('demo@southsteak.com');
  await page.getByLabel('Password', { exact: true }).fill('Steak123!');
  await page.getByRole('button', { name: 'LOGIN', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect');
  await page.getByLabel('Password', { exact: true }).fill('NewSteak123!');
  await page.getByRole('button', { name: 'LOGIN', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(runtimeErrors).toEqual([]);
});

for (const width of [320, 375, 768, 1084]) {
  test(`forgot password fits ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 629 });
    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: 'FORGOT PASSWORD' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 1084) await page.screenshot({ path: 'test-results/forgot-password-desktop.png', fullPage: true });
    await page.getByRole('link', { name: 'Back to Login' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}
