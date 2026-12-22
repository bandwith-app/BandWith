import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import type { NotificationTarget } from '../../src/lib/notificationRouting';
import { keepEditing, question } from '../support/b2';
import { eventDetail, openCreate, openEvent, openEventOptions, SEED } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';
import { FOCUS, openWithFocusSongs, type SeedNote } from '../support/live';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * A page opened by a notification is in front of whatever is on screen: every
 * destination over every screen that can be on top. DESTINATIONS is typed on
 * the app's own list (NotificationTarget): a new one without a row here
 * doesn't compile (pnpm e2e:typecheck).
 */

interface Ids { rooftop: string; wedding: string; chat: string; otherChat: string; poll: string; quote: string }
interface Destination { detail: (i: Ids) => Record<string, unknown>; page: (app: App) => Locator }

const vis = (l: Locator) => l.filter({ visible: true });
const hub = (app: App, title: string) =>
  vis(app.page.locator('.bw-pane-hub').filter({ has: app.page.getByRole('heading', { name: app.t(title) }) })).last();
const home = (app: App) => vis(app.page.locator('.bw-pane-main')).filter({ hasText: 'Velvet Static' }).last();
const calendar = (app: App) => vis(app.page.locator('.bw-pane-main').filter({ has: app.page.getByRole('heading', { name: app.t('Calendar') }) })).last();

const DESTINATIONS: Record<NotificationTarget['screen'] | 'newGig', Destination[]> = {
  chat: [{ detail: (i) => ({ chatId: i.chat }), page: (app) => vis(app.page.locator('.bw-chat-detail')).filter({ hasText: /Velvet Static/i }).last() }],
  event: [
    { detail: (i) => ({ eventId: i.rooftop }), page: (app) => eventDetail(app).filter({ hasText: SEED.gigToday }) },
    { detail: () => ({}), page: calendar },
  ],
  poll: [{ detail: (i) => ({ pollId: i.poll }), page: (app) => vis(app.page.getByRole('dialog')).filter({ hasText: SEED.poll }).last() }],
  quotes: [
    { detail: () => ({}), page: (app) => hub(app, 'Quotes') },
    { detail: (i) => ({ quoteId: i.quote }), page: (app) => vis(app.page.locator('.bw-pane-detail')).filter({ hasText: /40th birthday party/i }).last() },
  ],
  finance: [{ detail: () => ({}), page: (app) => hub(app, 'Money flow') }],
  invites: [{ detail: () => ({}), page: home }],
  bandMembers: [{ detail: () => ({}), page: (app) => vis(app.page.locator('.bw-pane-hub')).filter({ hasText: SEED.members[0] }).last() }],
  repertoire: [{ detail: () => ({}), page: (app) => hub(app, 'Repertoire') }],
  songSuggestions: [{ detail: () => ({}), page: (app) => vis(app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true })).last() }],
  deputyGigs: [{ detail: () => ({}), page: (app) => vis(app.page.getByRole('dialog', { name: app.t('Sub gigs'), exact: true })).last() }],
  home: [{ detail: () => ({}), page: home }],
  // Not a notification: "Add a gig" in the quiet band email, same handler.
  newGig: [{ detail: () => ({}), page: (app) => vis(app.page.locator('[data-wizard-type="gig"]')).last() }],
};
const ROWS = Object.entries(DESTINATIONS).flatMap(([screen, list]) =>
  list.map((d, n) => ({ ...d, screen, name: n ? `${screen} (${n + 1})` : screen })));

const push = (app: App, detail: Record<string, unknown>) =>
  app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);

const idsOf = async (app: App): Promise<Ids> => {
  const db = (await app.readDb()) as Record<string, Array<Record<string, string>>>;
  const event = (title: string) => db.events.find((e) => e.title === title)!.id;
  return { rooftop: event(SEED.gigToday), wedding: event(SEED.wedding), chat: db.chats[0].id, otherChat: db.chats[1].id, poll: db.rehearsal_polls[0].id, quote: db.quotes[0].id };
};

/** What a finger meets in the middle of the screen belongs to the page. */
const inFront = (page: Locator) =>
  page
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint((Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2, (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2);
      return !!hit && el.contains(hit);
    }, undefined, { timeout: 1500 })
    .catch(() => false);

const NOTES: SeedNote[] = FOCUS.slice(0, 2).map((song, n) => ({ id: `20000000-0000-4000-8000-000000000b0${n}`, song, preset: 'tempo', forMe: true, byOther: true, daysBefore: 7 }));

type Open = (app: App, i: Ids, dest: Record<string, unknown>) => Promise<unknown>;
const over = async (app: App, dest: Record<string, unknown>, top: Record<string, unknown>, page: Locator) => {
  await push(app, dest);
  await app.settle();
  await push(app, top);
  await expect(page).toBeVisible();
  await app.settle();
};
const SCREENS: Record<string, Open> = {
  'a gig': (app) => openEvent(app, SEED.wedding),
  'a gig over that same page': (app, i, d) => over(app, d, { screen: 'event', eventId: i.wedding }, eventDetail(app).filter({ hasText: SEED.wedding })),
  'a chat over that same page': (app, i, d) => over(app, d, { screen: 'chat', chatId: i.otherChat }, vis(app.page.locator('.bw-chat-detail')).last()),
  'the Settings hub': (app) => openHub(app),
  'the Inbox': async (app) => {
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}, \\d`) }).first().click();
    await app.settle();
  },
  'the Create menu': (app) => app.tab('Create'),
  'a gig’s Options': async (app) => { await openEvent(app, SEED.wedding); await openEventOptions(app); },
  'a song': async (app) => { await openRepertoire(app); await openSong(app, 'Ferry Lights'); },
  'Practice': async (app) => {
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await songPage(app).getByRole('button', { name: new RegExp(app.t('Practice')) }).filter({ visible: true }).first().click();
    await app.settle();
  },
  'the chord editor': async (app) => {
    await openRepertoire(app);
    await openSong(app, 'Paper Boats');
    await songPage(app).getByRole('button', { name: app.t('Place chords'), exact: true }).click();
    await app.settle();
  },
  'Band files': (app) => openHubPage(app, 'Band files'),
  'To practice': async (app) => {
    const more = app.page.getByTestId('your-turn').getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
    if (await more.isVisible()) await more.click();
    await app.page.getByRole('button', { name: `${app.t('See all')}: ${app.t('To practice')}` }).click();
    await app.settle();
  },
};

for (const [screen, open] of Object.entries(SCREENS))
  test(`every notification opens in front of ${screen}`, async ({ app }) => {
    test.setTimeout(240_000);
    if (screen === 'To practice') await openWithFocusSongs(app, undefined, NOTES);
    const i = await idsOf(app);
    const wrong: string[] = [];
    for (const row of ROWS) {
      const detail = { screen: row.screen, ...row.detail(i) };
      await app.page.reload();
      await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
      await app.settle();
      await open(app, i, detail);
      await push(app, detail);
      const ok = await expect.poll(() => inFront(row.page(app)), { timeout: 5000 }).toBe(true).then(() => true, () => false);
      if (!ok) wrong.push(row.name);
    }
    // All of them at once: which destinations stay behind this screen.
    expect(wrong, `behind ${screen}`).toEqual([]);
  });

test('typed text asks first, and Keep editing opens nothing, for every notification', async ({ app }) => {
  test.setTimeout(120_000);
  const i = await idsOf(app);
  await openCreate(app, 'Add personal gig');
  const title = app.page.getByPlaceholder(app.t('e.g. Solo acoustic set @ The Blue Room'), { exact: true });
  await title.fill('Hudson Yards solo set');
  for (const row of ROWS) {
    await push(app, { screen: row.screen, ...row.detail(i) });
    const q = question(app, 'Save as a draft?');
    await expect(q, row.name).toBeVisible();
    await keepEditing(app, q);
    await expect(title, row.name).toHaveValue('Hudson Yards solo set');
  }
});
