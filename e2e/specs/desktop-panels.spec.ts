import { test, expect, type App } from '../fixtures';
import { backToList, openRepertoire, openSong, openSongMenus, playOnPage, songPage, transport } from '../support/songs';
import { serveTrack } from '../support/practice';
import { calendarScreen, chatScreen, lastTabName } from '../support/tabs';

/**
 * Owner 12-18 (web, desktop, three columns): "when a panel is open on the
 * right and I change menu, it doesn't show me the new thing until I close
 * the panel by hand. When I change menu or click somewhere else I must always
 * and immediately see what I clicked."
 *
 * The Inbox (its list and the notification it opened in the right column)
 * stayed over every tab: Calendar, Chat and Home were highlighted in the nav
 * but the Inbox kept the screen, and Settings opened its hub under it. A tab
 * (or Settings) now closes it, on every window size.
 *
 * And the mini player (owner's screenshot, Repertoire with a song practised
 * in the right column): it stays whole above the right column.
 */

const DESKTOP = { viewport: { width: 1600, height: 900 }, screen: { width: 1600, height: 900 }, isMobile: false, hasTouch: false };

const bell = (app: App) => app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true }).first();
const inbox = (app: App) => app.page.getByRole('heading', { name: app.t('Inbox'), exact: true }).filter({ visible: true });
const notificationDetail = (app: App) => app.page.getByText(app.t('Notification detail'), { exact: true }).filter({ visible: true });
const tabButton = (app: App, name: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${app.t(name)}(, \\d+\\+? unread)?$`) }).filter({ visible: true }).first();

/** The point at the middle of `loc` belongs to it (nothing covers it). */
const onTop = (loc: ReturnType<App['page']['locator']>) =>
  loc.first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + Math.min(b.width / 2, 120), b.top + Math.min(b.height / 2, 20));
    return !!hit && el.contains(hit);
  });

async function openInbox(app: App) {
  // The bell is on Home's header.
  if (!(await bell(app).isVisible())) await app.tab('Home');
  await bell(app).click();
  await app.settle();
  await expect(inbox(app)).toBeVisible();
  // 2.0: its rows open the real thing (the gig, the poll), so nothing else opens over the list.
}

async function tabShowsItself(app: App, name: 'Calendar' | 'Chat' | 'Home') {
  await tabButton(app, name).click();
  await app.settle();
  await expect(inbox(app), `${name}: the Inbox has left`).toHaveCount(0);
  await expect(notificationDetail(app), `${name}: its notification has left`).toHaveCount(0);
  if (name === 'Calendar') {
    await expect(calendarScreen(app.page, app.t).first()).toBeVisible();
    expect(await onTop(calendarScreen(app.page, app.t)), 'the Calendar is on top').toBe(true);
  }
  if (name === 'Chat') {
    await expect(chatScreen(app.page, app.t).first()).toBeVisible();
    expect(await onTop(chatScreen(app.page, app.t)), 'the Chat list is on top').toBe(true);
  }
}

/** A tap would reach it (on a phone the Inbox is a full-screen layer over the tab bar, with its own close). */
const reachable = (loc: ReturnType<App['page']['locator']>) => loc.click({ trial: true, timeout: 1_500 }).then(() => true, () => false);

async function inboxLeavesForEveryTab(app: App) {
  for (const name of ['Calendar', 'Chat', 'Home'] as const) {
    await openInbox(app);
    test.skip(!(await reachable(tabButton(app, name))), 'the Inbox covers the tabs here (full-screen layer)');
    await tabShowsItself(app, name);
  }
}

async function inboxLeavesForSettings(app: App) {
  await bell(app).click();
  await app.settle();
  await expect(inbox(app)).toBeVisible();
  const settings = app.page.getByRole('button', { name: lastTabName(app.t) }).filter({ visible: true });
  test.skip(!(await settings.count()), 'no Settings tab here (the Duo rail opens the hub from its avatar)');
  test.skip(!(await reachable(settings.first())), 'the Inbox covers the tabs here (full-screen layer)');
  await settings.first().click();
  await app.settle();
  await expect(inbox(app)).toHaveCount(0);
  const hub = app.page.getByRole('searchbox', { name: app.t('Find a tool or a setting') });
  await expect(hub.first()).toBeVisible();
  expect(await onTop(hub), 'the Account hub is on top').toBe(true);
}

test.describe('desktop, three columns', () => {
  test.use(DESKTOP);
  // One desktop window is enough: run it once, on the full-flow tablet project.
  test.beforeEach(async ({}, info) => test.skip(info.project.name !== 'ipad-landscape', 'desktop window: once'));

  test('a tab change closes the Inbox', async ({ app }) => {
    await inboxLeavesForEveryTab(app);
  });

  test('Settings opens its hub above the Inbox, not under it', async ({ app }) => {
    await inboxLeavesForSettings(app);
  });

  test('the player stays whole above the song in the right column', async ({ app }) => {
    await serveTrack(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    // The song plays on its own page (Repertoire 2.0): its player first, then the mini player over another song.
    await playOnPage(app);
    const whole = async (player: ReturnType<App['page']['locator']>) => {
      await app.settle();
      const hidden = await player.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const out: string[] = [];
        for (const x of [b.left + 28, b.left + b.width / 4, b.left + b.width / 2, b.right - b.width / 4, b.right - 28])
          for (const y of [b.top + 14, b.top + b.height / 2, b.bottom - 14]) {
            const hit = document.elementFromPoint(x, y);
            if (!el.contains(hit)) out.push(`${Math.round(x)},${Math.round(y)}`);
          }
        return out;
      });
      expect(hidden, 'no part of the player is under another layer').toEqual([]);
      const vp = app.page.viewportSize()!;
      const box = (await player.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    };
    await openSongMenus(app);
    await whole(transport(app));
    // Playing, the song has the whole window (3.35), and "Back to the list" stops it: the mini player over another
    // song, that this test looked at too, is on the Duo's two pages only (ipad-player-switch).
    await backToList(app);
    await app.page.getByTestId('rep-song-row').filter({ hasText: 'Paper Boats', visible: true }).first().click();
    // Beside the list one page comes in as the other goes.
    await expect(songPage(app)).toHaveCount(1);
    await expect(songPage(app)).toHaveAttribute('aria-label', 'Paper Boats');
    await expect(app.page.getByRole('region', { name: app.t('Now playing') })).toHaveCount(0);
  });
});

/**
 * A tablet held upright: a hub's detail (a song, a member…) slides over from
 * the right and the list and the tab bar dim behind it. A tap on a dimmed tab
 * only closed the slide-over; the tab needed a second tap. Now it goes there.
 */
const scrim = (app: App) => app.page.locator('.bw-hub-scrim');
/** A tap where the control shows (under the dimming scrim, which takes the tap). */
async function tapThrough(app: App, loc: ReturnType<App['page']['locator']>, at: 'centre' | 'start' = 'centre') {
  const b = (await loc.boundingBox())!;
  // A list row runs on under the slide-over: its start is the part in view.
  await app.page.mouse.click(at === 'start' ? b.x + 40 : b.x + b.width / 2, b.y + b.height / 2);
  await app.settle();
}

test('@smoke a tab tapped beside a slide-over detail opens at once', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  test.skip(!(await scrim(app).count()), 'the detail slides over only on a tablet held upright');
  // Its start: on the narrowest tablet its middle is under the song.
  await tapThrough(app, tabButton(app, 'Calendar'), 'start');
  await expect(songPage(app)).toHaveCount(0);
  await expect(scrim(app)).toHaveCount(0);
  await expect(calendarScreen(app.page, app.t).first()).toBeVisible();
  expect(await onTop(calendarScreen(app.page, app.t)), 'the Calendar is on top').toBe(true);
});

test('@smoke another row tapped beside a slide-over detail opens at once', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  test.skip(!(await scrim(app).count()), 'the detail slides over only on a tablet held upright');
  const row = (title: string) => app.page.getByTestId('rep-song-row').filter({ hasText: title, visible: true }).first();
  await tapThrough(app, row('Crazy in Love'), 'start');
  await expect(songPage(app)).toHaveAttribute('aria-label', 'Crazy in Love');
  // The open song's own row closes it, as before.
  await tapThrough(app, row('Crazy in Love'), 'start');
  await expect(songPage(app)).toHaveCount(0);
});

test('@smoke a tab change closes the Inbox and its notification', async ({ app }) => {
  await inboxLeavesForEveryTab(app);
});

test('@smoke Settings opens its hub above the Inbox, not under it', async ({ app }) => {
  await inboxLeavesForSettings(app);
});
