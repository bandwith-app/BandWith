import { test, expect } from '../fixtures';
import { liveTransport } from '../support/live';
import { settle } from '../support/settle';

/** Live opened from Home: Exit Live is Home again, not the gig's page (it was). */
test.use({ role: 'admin', autoOpen: false });

test('Live opened from Home exits to Home @smoke @duo-book', async ({ app }) => {
  await app.open();
  const { page, t } = app;
  await settle(page);
  const go = () => page.getByRole('button', { name: t('Live'), exact: true }).filter({ visible: true }).first();
  await go().click();
  await expect(liveTransport(page)).toBeVisible();
  const exit = page.getByRole('button', { name: t('Exit Live') }).filter({ visible: true }).first();
  // The book pose keeps it in Options.
  if (!(await exit.count())) await page.getByRole('button', { name: t('Options'), exact: true }).filter({ visible: true }).first().click();
  await exit.click();
  await expect(liveTransport(page)).toHaveCount(0);
  await settle(page);
  await expect(go()).toBeVisible();
  await expect(page.getByRole('button', { name: t('Open Live') }).filter({ visible: true })).toHaveCount(0);
});
