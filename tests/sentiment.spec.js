import { test, expect } from '@playwright/test';

const row = { id: 1, date: '2020-05-10', name: 'Test Customer', keywords: 'Great food', post: 'Great Ribeye and Wagyu!', platform: 'facebook', products: ['ribeye','wagyu'], resultId: 1, sentiment: 'positive', score: 1, model: 'English-Taglish lexicon', version: 'en-tl-lexicon-v1', needsReview: true, reason: 'Rule-based suggestion.', evidence: [{ term: 'great', negated: false, weight: 1 }], reviewNote: null };

async function signedIn(page) {
  await page.route('**/api/index.php?**', route => route.fulfill({ json: { user: { id: 1, name: 'Owner', role: 'owner', status: 'active' }, csrfToken: 'test-token' } }));
}

test('Saved feedback totals, filters and owner review', async ({ page }) => {
  await signedIn(page);
  let saved = row;
  await page.route('**/api/feedback.php?**', route => {
    const query = new URL(route.request().url()).searchParams;
    const included = (query.get('product') !== 'general') && (query.get('sentiment') === 'all' || query.get('sentiment') === saved.sentiment);
    return route.fulfill({ json: { today: '2026-10-04', canEdit: true, availableRange: { start: '2020-05-10', end: '2020-05-10' }, summary: { total: 1, positive: saved.sentiment === 'positive' ? 1 : 0, neutral: 0, negative: saved.sentiment === 'negative' ? 1 : 0, pending: saved.needsReview ? 1 : 0, unanalyzed: 0 }, rows: included ? [saved] : [], page: 1, pages: 1, totalRows: included ? 1 : 0 } });
  });
  await page.route('**/api/feedback.php', async route => {
    const input = route.request().postDataJSON();
    expect(input.baseResultId).toBe(1);
    expect(input.note).toBe('Owner reviewed the complete post');
    saved = { ...saved, sentiment: input.sentiment, products: input.products, resultId: 2, needsReview: false, score: null, model: 'Owner review', version: 'manual-v1', reviewNote: input.note };
    await route.fulfill({ json: { message: 'Review saved.' } });
  });
  await page.goto('/sentiment');
  await expect(page.getByText('Test Customer', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'negative sentiment', exact: true }).click();
  await expect(page.getByText(/No feedback matches these filters/)).toBeVisible();
  await page.getByRole('button', { name: 'Show all sentiments' }).click();
  await page.getByText('Confirm or correct result', { exact: true }).click();
  await page.getByLabel('Sentiment', { exact: true }).selectOption('negative');
  await page.getByLabel('Product assignment', { exact: true }).selectOption('general');
  await page.getByLabel('Review note', { exact: true }).fill('Owner reviewed the complete post');
  await page.getByRole('button', { name: 'Save reviewed result' }).click();
  await expect(page.getByText('Owner reviewed', { exact: true })).toBeVisible();
  await expect(page.getByText('General / unassigned', { exact: true }).last()).toBeVisible();
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('Import requires preview and explicit confirmation', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/feedback.php?**', route => route.fulfill({ json: { today: '2026-10-04', canEdit: true, availableRange: { start: null, end: null }, summary: { total: 0, positive: 0, neutral: 0, negative: 0, pending: 0, unanalyzed: 0 }, rows: [], page: 1, pages: 1, totalRows: 0 } }));
  const actions = [];
  await page.route('**/api/import-feedback.php', route => {
    const payload = route.request().postData() || '';
    const action = payload.includes('\r\ncommit\r\n') ? 'commit' : 'preview';
    actions.push(action);
    return route.fulfill({ json: action === 'preview' ? { fileName: 'feedback.csv', previewKey: 'scope', summary: { newReviews: 1, duplicates: 0, conflicts: 0, rejected: 0, blankRowsSkipped: 0, positive: 1, neutral: 0, negative: 0 }, rows: [{ sheet: 'CSV', row: 2, date: '2020-05-10', name: 'Test', post: 'Great food', products: [], status: 'accepted', sentiment: 'positive', reason: 'Provisional' }], rowCount: 1, issues: [], issueCount: 0, dateRange: { start: '2020-05-10', end: '2020-05-10' } } : { message: 'Feedback imported.' } });
  });
  await page.goto('/sentiment');
  await page.getByRole('button', { name: 'Import Feedback', exact: true }).click();
  await page.getByLabel('Excel or CSV file').setInputFiles({ name: 'feedback.csv', mimeType: 'text/csv', buffer: Buffer.from('DATE,NAME,KEYWORDS,POST\n2020-05-10,Test,,Great food\n') });
  await page.getByRole('button', { name: 'Preview feedback' }).click();
  await expect(page.getByRole('button', { name: 'Import valid feedback' })).toBeDisabled();
  await page.getByLabel(/I reviewed the preview/).check();
  await page.getByRole('button', { name: 'Import valid feedback' }).click();
  await expect(page.getByText('Feedback imported.', { exact: true })).toBeVisible();
  expect(actions).toEqual(['preview','commit']);
});
