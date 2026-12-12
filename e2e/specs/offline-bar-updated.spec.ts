import { test, expect } from '../fixtures';
import { openHub } from '../support/hub';

/**
 * Offline phase 1 (owner, 12-11: "contents up to date to the last
 * connection"): with no signal the app's bar says when this phone last heard
 * from the band's data, and it fits on every screen (phone, Duo postures,
 * iPad): one line, inside the window, nothing cut off.
 */
test('@smoke offline, the bar says when the app was last updated, on one line that fits', async ({ app, context }) => {
  await openHub(app);
  // Last heard from the database 5 minutes ago (noted by the client on every answer).
  await app.page.evaluate(() => localStorage.setItem('bw-last-synced-at', String(Date.now() - 5 * 60_000)));
  await app.page.reload();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true, includeHidden: true }).first()).toBeAttached({ timeout: 30_000 });
  await app.settle();
  await context.setOffline(true);
  const prefix = app.t('Offline · updated {when}', { when: '§' }).split('§')[0];
  const bar = app.page.getByRole('status').filter({ hasText: prefix }).first();
  await expect(bar).toBeVisible();
  const text = await bar.innerText();
  // Today: the time alone (the bar writes in capitals, bw-label-sm).
  expect(text).toMatch(/\d{1,2}[:.]\d{2}/);
  const span = bar.locator('span').first();
  const fits = await span.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits, `the words fit: "${text}"`).toBe(true);
  const box = (await bar.boundingBox())!;
  const viewport = app.page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  await app.check('offline bar with the last update');
  await context.setOffline(false);
});
