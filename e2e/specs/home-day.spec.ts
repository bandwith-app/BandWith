import type { Page } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, SEED, systemBack } from '../support/flows';
import { readFaultsFromStart, setReadFaults } from '../support/b2';
import { signUpSolo } from '../support/solo';
import { NOTICE_ID, seedNotice, type Notice } from '../support/spot';
import { DUO_CLOSED_P } from '../support/devices';
import { pushTarget } from '../../src/lib/notificationRouting';
import { brokenWords, cutText, largeText } from '../support/largeText';

/**
 * Home on two panes (computer, tablet, open Duo): the band's day on the right
 * side, never empty and never a gig nobody asked for. The next date with who
 * is in and what is missing, what changed, the numbers.
 */

const shot = async (app: App, name: string) => {
  await app.settle();
  if (process.env.SHOTS_DIR) await app.page.screenshot({ path: `${process.env.SHOTS_DIR}/${test.info().project.name}-${name}.png` });
};
/** One Back, and whether there was anything to go back from (the app's own answer: src/lib/backStack.ts). */
const backTakesAStep = (app: App) =>
  app.page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(key);
    return key.defaultPrevented;
  });
const day = (app: App) => app.page.locator('.bw-home-day');
const twoPane = (page: Page) => page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));

/** The next gig in two days, one person who hasn't answered and one who can't; three notices about it all. */
const plan = (app: App, inDays = 2) =>
  app.editDb((db, { me }) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session')!;
    const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    // The page's clock is its own: today is the seed's gig, now its newest message (12 minutes old).
    const later = (from: string, days: number) => new Date(Date.parse(`${from}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
    const now = Math.max(...db.notifications.map((n) => Date.parse(n.created_at as string))) + 12 * 60_000;
    const today = gig.event_date as string;
    for (const e of db.events) if (e !== gig && (e.event_date as string) > today) e.date = e.event_date = later(e.event_date as string, inDays + 1);
    gig.date = gig.event_date = later(today, inDays);
    const names = Object.fromEntries(db.profiles.map((p) => [p.id, p.full_name as string]));
    const rows = db.event_members.filter((m) => m.event_id === gig.id && m.user_id !== me);
    rows[0].status = 'pending';
    rows[1].status = 'declined';
    const note = (n: number, type: string, data: object, minutes: number) => ({
      id: `e2e00000-0000-4000-8000-0000000d00${10 + n}`, user_id: me, band_id: gig.band_id, type, title: 'As sent', body: 'As sent', data, read: false,
      priority: 'normal', reference_id: gig.id, reference_type: 'event', archived: false, read_at: null, created_at: new Date(now - minutes * 60_000).toISOString(),
    });
    const [second] = db.event_members.filter((m) => m.event_id === wedding.id && m.user_id !== me);
    db.notifications.push(
      note(1, 'member_dropped_out', { event_id: gig.id, response: 'declined', member_user_id: rows[1].user_id, member_name: names[rows[1].user_id as string] }, 25),
      note(2, 'event_confirmed', { event_id: wedding.id, response: 'confirmed', member_user_id: second.user_id, member_name: names[second.user_id as string] }, 190),
      // The next gig's time, before that no: still so, told.
      note(4, 'event_update', { event_id: gig.id, changes: ['time'], day_was: gig.event_date, day_now: gig.event_date, time_was: '20:00', time_now: gig.start_time }, 300),
      // Moved to a time the gig no longer has: not told.
      note(3, 'event_update', { event_id: wedding.id, changes: ['time'], day_was: wedding.event_date, day_now: wedding.event_date, time_was: '15:00', time_now: '03:33' }, 5),
    );
  });

test('@smoke @desktop the right side is the band’s day', async ({ app }) => {
  await plan(app);
  if (!(await twoPane(app.page))) {
    await expect(day(app)).toHaveCount(0);
    await shot(app, 'home-one-pane');
    return;
  }
  const region = app.page.getByRole('region', { name: app.t('The band’s day') });
  await expect(region).toBeVisible();
  await expect(region.getByTestId('next-up')).toContainText(app.t('In {count} days', { count: 2 }));
  await expect(region.getByTestId('day-lineup')).toContainText(app.t('No answer yet'));
  await expect(region.getByTestId('day-missing').getByRole('listitem').first()).toBeVisible();
  // What is still to do is counted, as listed.
  const missing = region.getByTestId('day-missing');
  await expect(missing).toContainText(app.t('{count} to go', { count: await missing.getByRole('listitem').count() }));
  await expect(region.getByTestId('day-changes').getByRole('listitem')).toHaveCount(2);
  // Who can't is in the lineup above: not said twice.
  await expect(region.getByTestId('day-lineup')).toContainText(app.t('Can’t be there'));
  await expect(region.getByTestId('day-changes')).not.toContainText(app.t('{name} can’t be there', { name: '' }).trim());
  await expect(app.page.locator('.bw-event-detail')).toHaveCount(0);
  await shot(app, 'day-admin');
  await app.check('the band’s day');
});

test('@smoke @desktop on the day of the gig: its times, the address, Live', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  const next = day(app).getByTestId('next-up');
  await expect(next).toContainText(SEED.gigToday);
  await expect(next.getByRole('button', { name: app.t('Live'), exact: true })).toBeVisible();
  await shot(app, 'day-today');
});

test('@smoke @desktop a row opens the gig at that spot; closing it, and system Back, bring the day back with the focus on the row', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  for (const [i, list] of ['day-lineup', 'day-missing', 'day-changes'].entries()) {
    const row = day(app).getByTestId(list).getByRole('button').first();
    await row.click();
    await expect(eventDetail(app)).toBeVisible();
    if (i < 2) await expect(eventDetail(app)).toContainText(SEED.gigToday);
    // The spot itself, lit.
    await expect(app.page.locator('[data-spotlight]').first()).toBeVisible();
    // Under a page it is out of reach, and still there.
    await expect(day(app)).toHaveAttribute('inert', '');
    await app.settle();
    // Someone who can't: their row is in the lineup's own sheet, with Find a sub.
    const sheet = app.page.getByRole('dialog', { name: app.t('Lineup') }).filter({ visible: true });
    if (await sheet.count()) await systemBack(app);
    await expect(sheet).toHaveCount(0);
    if (i === 1) await systemBack(app);
    else await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await expect(eventDetail(app)).toBeHidden();
    await expect(day(app)).not.toHaveAttribute('inert', '');
    await expect(row).toBeFocused();
  }
});

test('@smoke @desktop the next gig opened from its card: Back once is the day, and nothing is left behind it', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  const open = day(app).getByTestId('next-up').getByRole('button', { name: app.t('Open') }).first();
  await open.click();
  await expect(eventDetail(app)).toContainText(SEED.gigToday);
  await app.settle();
  await systemBack(app);
  await expect(app.page.locator('.bw-event-detail')).toHaveCount(0);
  await expect(open).toBeFocused();
  // Nothing more to go back through: the day stays, no gig opens.
  expect(await backTakesAStep(app)).toBe(false);
  await app.settle();
  await expect(app.page.locator('.bw-event-detail')).toHaveCount(0);
  await expect(day(app)).not.toHaveAttribute('inert', '');
  await expect(day(app).getByTestId('next-up')).toBeVisible();
});

test('@smoke @desktop a notification opened as the app starts: its gig, then Back is the day and no gig opens by itself', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  const wedding = (await app.readDb()).events.find((e) => e.title === 'Hudson Valley Wedding')!;
  const notice: Notice = { type: 'event_update', data: { event_id: wedding.id, band_id: wedding.band_id, changes: ['time'] } };
  await seedNotice(app, notice);
  // On the first frame that has the right side, while Home is still loading.
  await app.page.addInitScript((detail) => {
    const look = () => {
      if (!document.querySelector('.bw-home-day')) return void requestAnimationFrame(look);
      window.dispatchEvent(new CustomEvent('push-navigate', { detail }));
    };
    document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(look));
  }, { ...pushTarget(notice.type, notice.data)!, bandId: wedding.band_id as string, notificationId: NOTICE_ID });
  await app.page.goto('/');
  await expect(eventDetail(app)).toContainText('Hudson Valley Wedding', { timeout: 30_000 });
  await app.settle();
  await systemBack(app);
  await expect(app.page.locator('.bw-event-detail')).toHaveCount(0);
  await expect(day(app).getByTestId('next-up')).toContainText('Rooftop Session');
  await app.settle();
  await expect(app.page.locator('.bw-event-detail')).toHaveCount(0);
});

test('@smoke the Duo folded with the day showing: Home as on a phone, Back goes nowhere; open again, the day', async ({ app }) => {
  const { page } = app;
  if (!(await twoPane(page)) || test.info().project.name !== 'duo-book') return;
  await plan(app);
  const size = page.viewportSize()!;
  const regions = await page.evaluate(() => (window as unknown as { __bwRegions: object }).__bwRegions);
  const fold = async (r: object, w: number, h: number) => {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((x) => (window as unknown as { __bwApplyRegions: (r: unknown) => void }).__bwApplyRegions(x), { ...r, viewport: { w, h } });
    await app.settle();
  };
  await fold(DUO_CLOSED_P, 466, 678);
  await expect(day(app)).toHaveCount(0);
  await expect(page.getByTestId('next-up').filter({ visible: true })).toHaveCount(1);
  // No empty step left by the fold.
  expect(await backTakesAStep(app)).toBe(false);
  await app.settle();
  await expect(page.locator('.bw-event-detail')).toHaveCount(0);
  await expect(page.getByTestId('next-up').filter({ visible: true })).toHaveCount(1);
  await app.check('Home, folded');
  await fold(regions, size.width, size.height);
  await expect(day(app).getByTestId('next-up')).toBeVisible();
  await expect(page.getByTestId('next-up')).toHaveCount(1);
});

test('@smoke @desktop who can’t: Find a sub opens from their row; closed, the gig, then the day', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  const find = day(app).getByTestId('day-lineup').getByRole('button', { name: app.t('Find a sub') });
  await expect(find).toHaveCount(1);
  await find.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Find a sub') });
  await expect(sheet).toBeVisible();
  await app.settle();
  await shot(app, 'day-find-sub');
  await systemBack(app);
  await expect(sheet).toHaveCount(0);
  await expect(eventDetail(app)).toContainText(SEED.gigToday);
  await systemBack(app);
  await expect(eventDetail(app)).toBeHidden();
  await expect(find).toBeFocused();
});

test('@smoke @desktop long names: band, gig, place and people stay whole, at both text sizes', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await app.editDb((db) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session')!;
    gig.title = 'Thanksgiving Weekend Homecoming Celebration';
    gig.venue_name = 'Metropolitan Waterfront Conservatory Ballroom';
    gig.venue_address = '1200 Constitution Avenue';
    db.bands.find((b) => b.id === gig.band_id)!.name = 'The Metropolitan Brooklyn Orchestra';
    for (const p of db.profiles) if (String(p.full_name).startsWith('Jonah')) p.full_name = 'Bartholomew Featherstonehaugh';
  });
  for (const scale of [1, 2]) {
    if (scale > 1) await largeText(app, scale);
    await app.settle();
    expect(await brokenWords(day(app)), `text at ${scale}`).toEqual([]);
    expect(await cutText(day(app)), `text at ${scale}`).toEqual([]);
    expect(await day(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await shot(app, `day-long-names-${scale}`);
  }
});

test('@smoke @desktop a gig opened from the list on the left closes on the day; Home again closes it too', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await app.page.getByTestId('coming-up').filter({ visible: true }).getByRole('button').last().click();
  await expect(eventDetail(app)).toBeVisible();
  await app.settle();
  await app.tab('Home');
  await app.settle();
  await expect(eventDetail(app)).toHaveCount(0);
  await expect(day(app).getByTestId('next-up')).toBeVisible();
  // Another tab has its own words there; Home has the day again.
  await app.tab('Chat');
  await app.settle();
  await expect(day(app)).toHaveCount(0);
  await app.tab('Home');
  await app.settle();
  await expect(day(app).getByTestId('next-up')).toBeVisible();
});

test('@smoke @desktop everyone says yes, then the gig is cancelled: the day follows', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await expect(day(app).getByTestId('day-lineup')).toContainText(app.t('Can’t be there'));
  await app.editDb((db) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session')!;
    for (const m of db.event_members) if (m.event_id === gig.id) m.status = 'confirmed';
  });
  await expect(day(app).getByTestId('day-lineup')).toContainText(app.t('Everyone is in'));
  await expect(day(app).getByTestId('day-lineup')).not.toContainText(app.t('Can’t be there'));
  // Cancelled: never next, and the next date takes its place.
  await app.editDb((db) => {
    db.events.find((e) => e.title === 'Rooftop Session')!.status = 'cancelled';
  });
  await expect(day(app).getByTestId('next-up')).not.toContainText('Rooftop Session');
  await expect(day(app).getByTestId('next-up')).toBeVisible();
});

test('@smoke @desktop an answer given on another phone: the day follows, with no reload', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  const lineup = day(app).getByTestId('day-lineup');
  await expect(lineup).toContainText(app.t('Can’t be there'));
  await app.page.evaluate(() => {
    type Row = { [k: string]: unknown };
    const w = window as unknown as { __here?: boolean; __bwDemoDb: () => Record<string, Row[]>; __bwDemoLive: (c: { table: string; eventType: 'UPDATE'; new: Row; old: Row }) => void };
    w.__here = true;
    const db = w.__bwDemoDb();
    const gig = db.events.find((e) => e.title === 'Rooftop Session')!;
    for (const m of db.event_members.filter((x) => x.event_id === gig.id && x.status !== 'confirmed')) {
      w.__bwDemoLive({ table: 'event_members', eventType: 'UPDATE', new: { ...m, status: 'confirmed' }, old: m });
    }
  });
  await expect(lineup).toContainText(app.t('Everyone is in'));
  expect(await app.page.evaluate(() => (window as unknown as { __here?: boolean }).__here), 'the page was not reloaded').toBe(true);
});

test('@smoke @desktop a narrower window and back: the day again, or the page that was open', async ({ app }) => {
  const { page } = app;
  // The Duo's halves come from the phone, not from the window.
  if (!(await twoPane(page)) || test.info().project.name.startsWith('duo')) return;
  const full = page.viewportSize()!;
  await page.setViewportSize({ width: 480, height: full.height });
  await expect(day(app)).toHaveCount(0);
  await expect(page.getByTestId('next-up').filter({ visible: true })).toHaveCount(1);
  await page.setViewportSize(full);
  await expect(day(app).getByTestId('next-up')).toBeVisible();
  await expect(page.getByTestId('next-up')).toHaveCount(1);
  await day(app).getByTestId('next-up').getByRole('button', { name: app.t('Open') }).first().click();
  await expect(eventDetail(app)).toBeVisible();
  await page.setViewportSize({ width: 480, height: full.height });
  await expect(eventDetail(app)).toBeVisible();
  await page.setViewportSize(full);
  await expect(eventDetail(app)).toBeVisible();
});

test('@smoke @desktop offline: the day stays, and the app says it is offline', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await app.page.context().setOffline(true);
  await expect(app.page.getByRole('status').filter({ hasText: /offline/i }).first()).toBeVisible();
  await expect(day(app).getByTestId('next-up')).toContainText('Rooftop Session');
  await shot(app, 'day-offline');
  await app.page.context().setOffline(false);
});

test('@smoke @desktop what changed can’t be read and there is no copy: said, with Try again', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await readFaultsFromStart(app, { notifications: 'fail' });
  await app.page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
    indexedDB.deleteDatabase('bandwith_offline_db');
  });
  await app.page.reload();
  const news = day(app).getByTestId('day-changes');
  await expect(news).toContainText(app.t('Couldn’t load what changed'));
  await setReadFaults(app, {});
  await news.getByRole('button', { name: app.t('Try again') }).click();
  await expect(news.getByRole('listitem')).toHaveCount(2);
});

test('@smoke @desktop what can’t be read is said, with Try again, never "nothing is missing"', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await readFaultsFromStart(app, { setlist_songs: 'fail', rehearsal_tasks: 'fail' });
  await app.page.reload();
  const missing = day(app).getByTestId('day-missing');
  await expect(missing).toContainText(app.t('Couldn’t check everything for this gig'));
  await expect(missing).not.toContainText(app.t('Nothing else is missing'));
  await shot(app, 'day-unread');
  await setReadFaults(app, {});
  await missing.getByRole('button', { name: app.t('Try again') }).click();
  await expect(missing).not.toContainText(app.t('Couldn’t check everything for this gig'));
  await expect(missing).toContainText(app.t('No rider yet'));
});

test('@smoke @desktop the lineup can’t be read, with a copy from before: the names, said as not read, never "everyone is in"', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await app.editDb((db) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session')!;
    for (const m of db.event_members) if (m.event_id === gig.id) m.status = 'confirmed';
  });
  const lineup = day(app).getByTestId('day-lineup');
  await expect(lineup).toContainText(app.t('Everyone is in'));
  await readFaultsFromStart(app, { event_members: 'fail' });
  await app.page.reload();
  // The names are the last answers known: said first, above them.
  await expect(lineup).toContainText(app.t('Couldn’t update. This is a saved copy.'));
  await expect(lineup).not.toContainText(app.t('Everyone is in'));
  await expect(lineup).toContainText('Jonah');
  const text = (await lineup.innerText()).toLowerCase();
  const said = text.indexOf(app.t('Couldn’t update. This is a saved copy.').toLowerCase());
  expect(said).toBeGreaterThan(-1);
  expect(said).toBeLessThan(text.indexOf('jonah'));
  await shot(app, 'day-lineup-unread');
  await setReadFaults(app, {});
  await lineup.getByRole('button', { name: app.t('Try again') }).click();
  await expect(lineup).toContainText(app.t('Everyone is in'));
  await expect(lineup).not.toContainText(app.t('Couldn’t update. This is a saved copy.'));
});

test('@smoke @desktop the dates still being read, with no copy: never "no upcoming dates"', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await readFaultsFromStart(app, { events: 'slow' });
  await app.page.addInitScript(() => {
    const w = window as unknown as { __saidNone?: boolean };
    new MutationObserver(() => {
      if (document.querySelector('.bw-home-day [data-testid="next-up-empty"]')) w.__saidNone = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await app.page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
    indexedDB.deleteDatabase('bandwith_offline_db');
  });
  await app.page.reload();
  await expect(day(app).getByTestId('next-up')).toContainText('Rooftop Session', { timeout: 20_000 });
  expect(await app.page.evaluate(() => (window as unknown as { __saidNone?: boolean }).__saidNone ?? false)).toBe(false);
});

test('@smoke @desktop a new band: the first step to do, no zeros', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await app.editDb((db, { me }) => {
    db.events = [];
    db.event_members = [];
    db.songs = [];
    db.setlists = [];
    db.setlist_songs = [];
    db.notifications = [];
    db.band_members = db.band_members.filter((m) => m.user_id === me);
  });
  const step = day(app).getByTestId('day-first-step');
  await expect(step).toContainText(app.t('Add your songs'));
  await expect(day(app)).not.toContainText(app.t('Numbers'));
  await shot(app, 'day-new-band');
});

test('@smoke @desktop with the phone’s text at 200% no word is split and nothing is cut', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await plan(app);
  await largeText(app, 2);
  await app.settle();
  expect(await brokenWords(day(app))).toEqual([]);
  expect(await cutText(day(app))).toEqual([]);
  expect(await day(app).evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing runs off the side').toBeLessThanOrEqual(1);
  await shot(app, 'day-200');
});

for (const lang of ['it', 'de', 'fr', 'es', 'pt'] as const) {
  test.describe(lang, () => {
    test.use({ lang });
    test(`@smoke @desktop the day in ${lang}: every word translated, nothing off the side`, async ({ app }) => {
      if (!(await twoPane(app.page))) return;
      await plan(app);
      await expect(app.page.getByRole('region', { name: app.t('The band’s day') })).toBeVisible();
      await expect(day(app).getByTestId('day-missing').getByRole('listitem').first()).toBeVisible();
      for (const en of ['Still missing', 'What changed', 'Numbers', 'No answer yet']) await expect(day(app)).not.toContainText(en, { ignoreCase: false });
      expect(await day(app).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await shot(app, `day-${lang}`);
    });
  });
}

test.describe('a member', () => {
  test.use({ role: 'member' });
  test('@smoke @desktop their own answer, fee and songs; never the band’s money or who answered', async ({ app }) => {
    if (!(await twoPane(app.page))) return;
    await plan(app);
    const mine = day(app).getByTestId('day-mine');
    await expect(mine).toContainText(app.t("You're in"));
    await expect(mine).toContainText(app.t('Your fee'));
    await expect(day(app).getByTestId('day-lineup')).toHaveCount(0);
    await expect(day(app).getByTestId('day-missing')).toHaveCount(0);
    await expect(day(app)).not.toContainText(app.t('BOOKED · {year}', { year: '' }).trim());
    // An answer told to someone who was an admin then: not theirs to see now.
    await expect(day(app).getByTestId('day-changes')).not.toContainText(app.t('{name} is in', { name: '' }).trim());
    await shot(app, 'day-member');
    await mine.getByRole('button').first().click();
    await expect(eventDetail(app)).toContainText(SEED.gigToday);
  });
});

test.describe('a member, a gig in euros', () => {
  test.use({ role: 'member' });
  test('@smoke @desktop their fee has the gig’s own sign, on the card and on the right side', async ({ app }) => {
    await plan(app);
    await app.editDb((db) => {
      db.events.find((e) => e.title === 'Rooftop Session')!.currency = 'EUR';
    });
    const card = app.page.getByTestId('next-up').filter({ visible: true }).first();
    const said = (await twoPane(app.page)) ? day(app).getByTestId('day-mine') : card;
    await expect(said).toContainText(/€\s?\d/);
    await expect(said).not.toContainText('$');
    await shot(app, 'day-euros');
    await app.check('Home, a fee in euros');
  });
});

test('@smoke @desktop a solo account: its own dates and pay, nobody else', async ({ app }) => {
  if (!(await twoPane(app.page))) return;
  await signUpSolo(app);
  const own = app.page.getByRole('region', { name: app.t('Your day') });
  await expect(own.getByTestId('home-day')).toBeVisible();
  await expect(own.getByTestId('day-lineup')).toHaveCount(0);
  await expect(own.getByTestId('day-missing')).toHaveCount(0);
  await expect(own.getByTestId('day-changes')).toHaveCount(0);
  // Nothing planned: the first date is asked once, under "Start here", and it is their own.
  const firstDate = app.page.getByTestId('solo-start').getByRole('button', { name: new RegExp(escapeRe(app.t('Add your first date'))) });
  await expect(firstDate).toBeVisible();
  await expect(own.getByTestId('next-up-empty')).toHaveText(app.t('No upcoming dates'));
  await shot(app, 'day-solo-empty');
  // The signal goes: there are still none, as read before, and one can be added.
  await app.page.context().setOffline(true);
  await expect(app.page.getByRole('status').filter({ hasText: /offline/i }).first()).toBeVisible();
  await app.settle();
  await expect(firstDate).toBeVisible();
  await expect(own).not.toContainText(app.t('Couldn’t load your dates'));
  await app.page.context().setOffline(false);
  await app.editDb((db, { me }) => {
    db.events = [{
      id: 'e2e00000-0000-4000-8000-0000000d0099', band_id: null, created_by: me, title: 'Riverside solo set', event_type: 'gig', status: 'confirmed', event_date: '2026-11-18', date: '2026-11-18',
      start_time: '19:00', end_time: '21:00', venue_name: 'Riverside Cafe', venue_address: '20 Dock St', venue_city: 'Brooklyn', fee: 150, attachments: [], is_recurring: false, created_at: '2026-11-10T12:00:00Z', updated_at: '2026-11-10T12:00:00Z',
    }];
    // As createPersonalGig saves it: the account's own row, with its pay.
    db.event_members = [{ id: 'e2e00000-0000-4000-8000-0000000d0098', event_id: 'e2e00000-0000-4000-8000-0000000d0099', user_id: me, role: 'solo', fee: 150, status: 'confirmed' }];
  });
  await expect(own.getByTestId('next-up')).toContainText('Riverside solo set');
  await expect(app.page.getByTestId('solo-start')).toHaveCount(0);
  await expect(own.getByTestId('day-mine')).toContainText('$150');
  await shot(app, 'day-solo');
});
