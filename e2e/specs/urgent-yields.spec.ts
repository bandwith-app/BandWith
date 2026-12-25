import { test, expect, type App } from '../fixtures';
import { escapeRe, SEED, systemBack, gigTitle } from '../support/flows';
import { tabScreenUp } from '../support/tabs';

/**
 * The urgent pop-up (an unanswered gig invitation) never draws over an open
 * sheet, modal or Stage mode: it steps aside while one is open and comes back
 * when it closes, on every device and Duo posture. So it does for a page a
 * notification opened, until the person leaves it.
 */

// (#298 makes the pop-up a modal alert dialog: role alertdialog.)
// UX audit B-15: the "Urgent" tag shows only within 7 days; every pop-up can be dismissed.
const urgent = (app: App) => app.page.getByRole('alertdialog').filter({ has: app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }) });

/**
 * The suite closes the pop-up whenever it is in the way, also while the app
 * opens (before the test starts): stop that and open the app again, so the
 * invitation shows up waiting (it is only state: nothing was answered).
 */
async function waitingInvite(app: App) {
  await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
  await app.page.reload();
  await expect(urgent(app)).toBeVisible({ timeout: 20_000 });
}

async function gigId(app: App): Promise<string> {
  const db = await app.readDb();
  const ev = (db.events as Array<{ id: string; title: string }>).find((e) => e.title === SEED.gigToday);
  if (!ev) throw new Error('seed gig not found');
  return ev.id;
}

/** A page opened from a notification: the pop-up never comes over it, only once the person leaves it. */
async function backFromTheGig(app: App) {
  await app.settle();
  await app.page.waitForTimeout(1000);
  await expect(urgent(app)).toHaveCount(0);
  await systemBack(app);
  await expect(urgent(app)).toBeVisible({ timeout: 10_000 });
}

test('@smoke the urgent pop-up steps aside for an open sheet and the gig a push opened, and comes back after', async ({ app }) => {
  await waitingInvite(app);

  // A sheet opens on its own (the "setlist ready without signal" push).
  const id = await gigId(app);
  await app.page.evaluate((eventId) => {
    window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId, livePack: true } }));
  }, id);
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Have the setlist with you, even without signal.'))) });
  await expect(sheet).toBeVisible();
  await expect(urgent(app)).toHaveCount(0);
  await app.check('sheet open, urgent pop-up out of the way');

  // Closed: the gig the push opened is not covered either. Left: the pop-up is back.
  await sheet.getByRole('button', { name: app.t('Not now'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await backFromTheGig(app);
});

test('@smoke system Back with the pop-up waiting closes the sheet, not the hidden pop-up', async ({ app }) => {
  await waitingInvite(app);
  // New chat has no back handler of its own: the app's back chain closes it.
  // Opened while the pop-up waits (its scrim covers the tabs: a programmatic click).
  const chatTab = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Chat'))}(,|$)`) }).first();
  await chatTab.evaluate((b) => (b as HTMLButtonElement).click());
  // The Chat screen is the one that hears "New chat" (ChatView), and it mounts
  // only once Home has left: sent before that, the event reached nobody and
  // the sheet never opened (CI 11-23, a runner drawing a frame a second).
  await tabScreenUp(app.page, app.t, 'Chat');
  await app.settle();
  await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('bw:new-chat')));
  const sheet = app.page.getByRole('dialog', { name: app.t('New chat'), exact: true });
  await expect(sheet).toBeVisible();
  await expect(urgent(app)).toHaveCount(0);

  await systemBack(app);
  await expect(sheet).toBeHidden();
  // The pop-up was only waiting: it is back once the sheet is gone.
  await expect(urgent(app)).toBeVisible({ timeout: 10_000 });
  await app.check('sheet closed by Back, urgent pop-up back');
  // Shown on its own, Back closes it as before.
  await systemBack(app);
  await expect(urgent(app)).toHaveCount(0);
});

for (const w of [
  { item: 'New gig', close: 'Close gig wizard', field: 'Event title' },
  { item: 'New quote', close: 'Close quote wizard', field: 'Client full name' },
]) {
  test(`@smoke the urgent pop-up waits while the ${w.item === 'New gig' ? 'gig editor' : 'quote wizard'} is open`, async ({ app }) => {
    await waitingInvite(app);
    // Create (+) under the pop-up's scrim: a programmatic click; the menu is a sheet, so the pop-up steps aside.
    const create = app.page.getByRole('button', { name: app.t('Create'), exact: true }).first();
    await create.evaluate((b) => (b as HTMLButtonElement).click());
    const menu = app.page.getByRole('dialog').last();
    await menu.getByRole('button', { name: new RegExp(`^${escapeRe(app.t(w.item))}`, 'i') }).first().click();
    await app.settle();
    // The editor is open (the menu has closed): the pop-up still waits, nothing covers the form.
    const field = w.item === 'New gig' ? gigTitle(app) : app.page
      .getByPlaceholder(app.t(w.field))
      .or(app.page.getByRole('textbox', { name: app.t(w.field), exact: true }))
      .filter({ visible: true })
      .first();
    await expect(field).toBeVisible();
    await expect(urgent(app)).toHaveCount(0);
    await field.click({ timeout: 3_000 });
    await app.check(`${w.item} open, urgent pop-up waiting`);

    // Closed (untouched: it just closes): the pop-up is back.
    // ✕ on phones; Cancel where the wizard sits beside its preview (Duo book, iPad).
    await app.page
      .getByRole('button', { name: app.t(w.close), exact: true })
      .or(app.page.getByRole('button', { name: app.t('Cancel'), exact: true }))
      .filter({ visible: true })
      .first()
      .click();
    await expect(urgent(app)).toBeVisible({ timeout: 10_000 });
  });
}

test('@smoke an urgent item that arrives while a sheet is open never flashes over it', async ({ app }) => {
  await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
  // Next launch: a sheet opens before the urgent item arrives (a slow phone:
  // the push opened it first). The page counts every pop-up card
  // added while it is open: not one may show, even for a frame.
  await app.page.addInitScript(() => {
    const w = window as unknown as { __urgentOverSheet: number; __urgentAt?: number };
    w.__urgentOverSheet = 0;
    // Opened once the app is on screen (its Home button), before the urgent
    // item has loaded.
    const put = () => {
      if (!document.body || document.getElementById('e2e-sheet')) return;
      const home = Array.from(document.querySelectorAll('button')).some(
        (x) => x.getAttribute('aria-label') === 'Home' || x.title === 'Home' || x.textContent?.trim() === 'Home',
      );
      if (!home) {
        requestAnimationFrame(put);
        return;
      }
      const d = document.createElement('div');
      d.id = 'e2e-sheet';
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-label', 'Sheet open first');
      document.body.appendChild(d);
      new MutationObserver((records) => {
        if (!document.getElementById('e2e-sheet')) return;
        for (const r of records) {
          for (const n of Array.from(r.addedNodes)) {
            if (n instanceof Element && (n.matches('[role="alertdialog"]') || n.querySelector('[role="alertdialog"]'))) w.__urgentOverSheet += 1;
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
      // When the pop-up card shows up at all (to tell "it waited" from "it came late").
      new MutationObserver(() => {
        if (!w.__urgentAt && document.querySelector('[role="alertdialog"] [aria-label="Dismiss alert"]')) w.__urgentAt = performance.now();
      }).observe(document.body, { childList: true, subtree: true });
    };
    document.addEventListener('DOMContentLoaded', put);
  });
  await app.page.reload();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible();
  await expect(app.page.getByRole('dialog', { name: 'Sheet open first' })).toBeAttached();
  // The inbox has loaded (the bell counts it): the urgent item is known and
  // waits behind the sheet; a moment more for its own check.
  await expect(
    app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Notifications'))}, `) }).first(),
  ).toBeAttached({ timeout: 20_000 });
  await app.page.waitForTimeout(1_500);
  expect(await app.page.evaluate(() => (window as unknown as { __urgentOverSheet: number }).__urgentOverSheet)).toBe(0);
  await expect(urgent(app)).toHaveCount(0);
  // The sheet closes: now it shows, at once. It was waiting, not arriving late
  // (a late one would leave this test proving nothing).
  const closedAt = await app.page.evaluate(() => {
    document.getElementById('e2e-sheet')?.remove();
    return performance.now();
  });
  await expect(urgent(app)).toBeVisible({ timeout: 10_000 });
  const shownAt = await app.page.evaluate(() => (window as unknown as { __urgentAt?: number }).__urgentAt ?? -1);
  expect(shownAt).toBeGreaterThanOrEqual(closedAt);
  expect(shownAt - closedAt).toBeLessThan(500);
});

test('Stage mode keeps the stage: the urgent pop-up waits until Stage closes', async ({ app }) => {
  test.skip(test.info().project.name === 'duo-laptop', 'laptop posture: Stage controls live on the Deck');
  await waitingInvite(app);
  const id = await gigId(app);
  // An unread row that brings no pop-up of its own: the app marks it read once the gig is open.
  const note = async () => (await app.readDb()).notifications.find((n) => n.type === 'song_suggestion')!;
  const { id: notificationId, read } = await note();
  expect(read).toBe(false);
  await app.page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('push-navigate', { detail }));
  }, { screen: 'event', eventId: id, notificationId });
  // The gig from the notification, not Home's own next gig: on an iPad that is the same one,
  // already beside the list. With Live opened from there first, the notification asks "Leave
  // Live?" and Escape answers that (Stay), so Live stayed open (CI 12-22, shard 26).
  await expect.poll(async () => (await note()).read).toBe(true);
  // Stage opened while the pop-up waits (as from a push or the other screen).
  const open = app.page.getByRole('button', { name: app.t('Open Live'), exact: true }).first();
  await expect(open).toBeAttached();
  await open.evaluate((b) => (b as HTMLButtonElement).click());
  const stage = app.page.getByRole('dialog', { name: app.t('Live: {title}', { title: SEED.gigToday }) });
  await expect(stage).toBeAttached();
  await expect(urgent(app)).toHaveCount(0);
  await app.check('Stage open, urgent pop-up waiting');

  await app.page.keyboard.press('Escape');
  await expect(stage).toHaveCount(0);
  await backFromTheGig(app);
});
