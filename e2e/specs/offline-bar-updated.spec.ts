import { test, expect, type App } from '../fixtures';
import { openHub } from '../support/hub';
import { openSetlist } from '../support/practice';

async function openInbox(app: App) {
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
  await app.settle();
}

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
  // Said at once; the bar comes with the next page (2.0: nothing moves under a finger).
  await expect(app.page.getByRole('status').getByText(prefix).first()).toBeVisible();
  await openInbox(app);
  const bar = app.page.locator('.bw-offline-bar').filter({ hasText: prefix });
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

/** Where every row and button on screen is, but the messages' and the bar's own. */
const places = (app: App) =>
  app.page.evaluate(() =>
    [...document.querySelectorAll('button, a, h1, h2, [data-inbox-row]')]
      .filter((e) => e.checkVisibility() && !e.closest('.bw-offline-bar, [data-bw-toast-live]'))
      // "Back, offline": the mark is in the name, the button is where it was. A tile's line under its name
      // ("To-dos: 1 due this week") is read again with the signal: the row is what must not move.
      .map((e) => `${(e.getAttribute('aria-label') ?? e.textContent ?? '').split(/[,:]/)[0].slice(0, 30)} ${Math.round(e.getBoundingClientRect().y)}`),
  );

test('@smoke the signal goes and comes back: no row moves on the page that is open', async ({ app, context }) => {
  const word = (source: string) => app.page.getByRole('status').getByText(app.t(source).split('·')[0].trim()).first();
  await app.settle();
  // Home, opened with signal: the words are read aloud, over nothing.
  const home = await places(app);
  expect(home.length).toBeGreaterThan(5);
  await context.setOffline(true);
  await expect(word('You’re offline · showing saved info')).toBeVisible();
  expect(await places(app), 'Home, with no signal').toEqual(home);
  // The mark on the page says it: no message over Live and Open.
  await expect(app.page.getByTestId('offline-mark').filter({ visible: true })).toHaveCount(1);
  await expect(app.page.locator('.bw-toast')).toHaveCount(0);

  // The Inbox, opened without: the bar is there, and stays when the signal is back.
  await openInbox(app);
  const bar = app.page.locator('.bw-offline-bar');
  await expect(bar).toBeVisible();
  const inbox = await places(app);
  await context.setOffline(false);
  await expect(bar).toContainText(app.t('Back online · up to date'), { ignoreCase: true });
  expect(await places(app), 'the Inbox, back online').toEqual(inbox);
  // Everything sent: the bar goes by itself, and its room stays until the page changes.
  await expect(bar).toBeHidden({ timeout: 8000 });
  expect(await places(app), 'the Inbox, later').toEqual(inbox);
});

// Antonio's Samsung, 12-29: "Back online" stayed from a song to its setlist and to the list, until Home.
test('@smoke back online, the bar goes by itself; its room goes with the section’s next page', async ({ app, context }) => {
  // (On the Duo it is on the rail.)
  const back = async () => {
    await app.page.locator('.bw-pane-detail').or(app.page.getByRole('toolbar', { name: app.t('Screen actions, search and profile') })).getByRole('button', { name: new RegExp(`^(${app.t('Back')}|${app.t('Go back')})`) }).filter({ visible: true }).last().click();
    await app.settle();
  };
  await openSetlist(app, 'Rooftop set');
  test.skip(await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane')), 'two columns: the list on the left stays where it is');
  await back();
  await context.setOffline(true);
  await app.page.getByRole('button').filter({ hasText: 'Rooftop set', visible: true }).first().click();
  await app.settle();
  const bar = app.page.locator('.bw-offline-bar');
  await expect(bar).toBeVisible();
  await context.setOffline(false);
  await expect(bar).toContainText(app.t('Back online · up to date'), { ignoreCase: true });
  await expect(bar).toBeHidden({ timeout: 8000 });
  await back();
  await expect(bar).toHaveCount(0);
});
