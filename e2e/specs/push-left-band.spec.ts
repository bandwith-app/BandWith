import { test, expect } from '../fixtures';

/**
 * Walk I5: an old notification from a band you have left opened the current
 * band's Quotes, which said "This quote was deleted."
 */
test('a quote notification from a band I am no longer in says so and opens nothing', async ({ app }) => {
  await app.open();
  await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('push-navigate', {
    detail: { screen: 'quotes', quoteId: 'e2e00000-0000-4000-8000-0000000e1000', bandId: 'e2e00000-0000-4000-8000-0000000a9999' },
  })));
  await expect(app.page.getByText(app.t('You’re no longer in that band.'))).toBeVisible({ timeout: 15_000 });
  await expect(app.page.getByText(app.t('This quote was deleted.'))).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible();
});
