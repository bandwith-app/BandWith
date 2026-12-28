import { test, expect, type App } from '../fixtures';
import { escapeRe, leaveForm, SEED, systemBack, gigTitle } from '../support/flows';
import { launchedOnCalendar, waitingInvite } from '../support/launchAsk';
import { tabScreenUp } from '../support/tabs';
import { stageName } from '../support/live';

/**
 * The urgent pop-up (an unanswered gig invitation) never draws over an open
 * sheet, modal or Stage mode: it steps aside while one is open and comes back
 * when it closes, on every device and Duo posture. So it does for a page a
 * notification opened, until the person leaves it.
 */

// (#298 makes the pop-up a modal alert dialog: role alertdialog.)
// UX audit B-15: the "Urgent" tag shows only within 7 days; every pop-up can be dismissed.
const urgent = (app: App) => app.page.getByRole('alertdialog').filter({ has: app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }) });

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
  { item: 'New gig', kind: 'gig', field: 'Event title' },
  { item: 'New quote', kind: 'quote', field: 'Client full name' },
] as const) {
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
    await leaveForm(app, w.kind);
    await expect(urgent(app)).toBeVisible({ timeout: 10_000 });
  });
}

test('@smoke Home already asks it on a row: no pop-up over it', async ({ app }) => {
  await app.page.removeLocatorHandler(app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }));
  await app.page.reload();
  // The band's invitation, its two answers in sight.
  await expect(app.page.getByRole('button', { name: `${app.t("I'm free")}: ${SEED.tentativeGig}` }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await app.page.waitForTimeout(5_000);
  await expect(urgent(app)).toHaveCount(0);
});

test('@smoke an urgent item that arrives while a sheet is open never flashes over it', async ({ app }) => {
  // A sheet opens before the urgent item arrives (a slow phone: the push opened it first). The page
  // counts every pop-up card added while it is open: not one may show, even for a frame.
  // Without the queue's quiet time (walk L1: 800 ms before anything comes up by itself), so that
  // "it was waiting" is still told apart from "it came late" by the time it shows in.
  await app.page.addInitScript(() => { (window as unknown as { __bwAutoSettle?: number }).__bwAutoSettle = 0; });
  const { arrive } = await launchedOnCalendar(app);
  await app.page.evaluate(() => {
    const w = window as unknown as { __urgentOverSheet: number; __urgentAt?: number };
    w.__urgentOverSheet = 0;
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
  });
  await expect(app.page.getByRole('dialog', { name: 'Sheet open first' })).toBeAttached();
  await arrive();
  // The inbox has been read: the urgent item is known and waits behind the sheet; a moment for its own check.
  await app.page.waitForTimeout(3_000);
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
  const stage = app.page.getByRole('dialog', { name: stageName(app, SEED.gigToday) });
  await expect(stage).toBeAttached();
  await expect(urgent(app)).toHaveCount(0);
  await app.check('Stage open, urgent pop-up waiting');

  await app.page.keyboard.press('Escape');
  await expect(stage).toHaveCount(0);
  await backFromTheGig(app);
});
