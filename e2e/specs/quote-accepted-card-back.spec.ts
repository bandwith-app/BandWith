import { test, expect } from '../fixtures';

/**
 * "Open the quote" on the accepted card opens that quote, and closing it goes back where the
 * person was (here Home), not to the Quotes list. The card sends what is pushed here.
 */
const WEDDING = '10000386-0000-4000-8000-000000000902'; // Q-2026-0014, accepted

test('@desktop a quote opened from the accepted card closes back to where the person was', async ({ app }) => {
  const urgent = app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true });
  if (await urgent.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) await urgent.click();
  await app.page.evaluate((quoteId) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId, back: true } })), WEDDING);
  const quote = app.page.getByRole('dialog').filter({ hasText: 'Q-2026-0014' });
  await expect(quote).toBeVisible();
  await app.page.keyboard.press('Escape');
  await expect(quote).toHaveCount(0);
  await expect(app.page.getByText('Q-2026-0013')).toHaveCount(0);
});
