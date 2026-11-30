import { test, expect, type App } from '../fixtures';
import { openChatTab } from '../support/hub';

/**
 * Small things noted by the release gate of 11-29 (f8f617bb8):
 * - the notifications button in the Duo rail read its count twice
 *   ("Notifications, 3 unread, 3 unread");
 * - the Inbox beside its detail (iPad landscape, Duo book) had two
 *   "Close notifications" buttons;
 * - a message's time read "07:09 PM": a 12-hour time with a leading zero.
 */

const bell = (app: App) => app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true });

test('@smoke the notifications button says its unread count once', async ({ app }) => {
  await expect(bell(app).first()).toBeVisible();
  const name = (await bell(app).first().getAttribute('aria-label')) ?? '';
  expect(name).toMatch(new RegExp(`^${app.t('Notifications')}(, \\d+\\+? \\w+)?$`));
  expect(name.match(/\d+\+?/g)?.length ?? 0, `"${name}"`).toBeLessThanOrEqual(1);
});

test('@smoke the Inbox beside its detail has one "Close notifications"', async ({ app }) => {
  // One pane (phones, portrait): the header's X and the wide button at the foot are both wanted.
  test.skip(!(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'))), 'two panes only');
  await bell(app).first().click();
  await app.settle();
  const close = app.page.getByRole('button', { name: app.t('Close notifications'), exact: true }).filter({ visible: true });
  await expect(close.first()).toBeVisible();
  await expect(close).toHaveCount(1);
  await close.click();
  await app.settle();
  await expect(app.page.getByRole('heading', { name: app.t('Inbox'), exact: true }).filter({ visible: true })).toHaveCount(0);
});

test('@smoke a message shows its time without a leading zero (12-hour clock)', async ({ app }) => {
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await expect(app.page.getByRole('textbox', { name: app.t('Message') })).toBeVisible();
  const times = app.page.locator('.bw-chat-detail').getByText(/^\d{1,2}:\d{2}\s?[AP]M$/);
  await expect(times.first()).toBeVisible();
  const all = await times.allInnerTexts();
  expect(all.length).toBeGreaterThan(0);
  for (const x of all) expect(x, 'a 12-hour time').not.toMatch(/^0\d:/);
});
