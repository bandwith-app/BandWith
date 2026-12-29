import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { eventDetail, SEED, systemBack } from '../support/flows';
import { openHubPage } from '../support/hub';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Walk 11, K3: a notification tapped with a song or a member open, then Back: the page came back on its first
 * row, or on its bare list. It comes back on the very same thing, where it was scrolled to.
 */

const vis = (l: Locator) => l.filter({ visible: true });
const push = async (app: App, detail: Record<string, unknown>) => {
  await app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);
  await app.settle();
};
type Ids = Record<'gig' | 'chat' | 'setlist' | 'quote', string>;
const idsOf = async (app: App): Promise<Ids> => {
  const db = (await app.readDb()) as Record<string, Array<Record<string, string>>>;
  return { gig: db.events.find((e) => e.title === SEED.wedding)!.id, chat: db.chats[0].id, setlist: db.setlists[0].id, quote: db.quotes[0].id };
};

/** What the notifications lead to. `backs`: how many Backs from there (a page over its own list takes two). `shows`: read first, then drawn. */
const TO: Record<string, { detail: (i: Ids) => Record<string, unknown>; backs?: number; shows?: (app: App) => Locator }> = {
  members: { detail: () => ({ screen: 'bandMembers' }) },
  'a member who joined': { detail: () => ({ screen: 'bandMembers', focus: { kind: 'member' } }) },
  'Money flow': { detail: () => ({ screen: 'finance' }) },
  'the Repertoire': { detail: () => ({ screen: 'repertoire' }) },
  'a setlist': { detail: (i) => ({ screen: 'repertoire', focus: { kind: 'setlist', id: i.setlist } }), backs: 2 },
  'sub gigs': { detail: () => ({ screen: 'deputyGigs' }) },
  'band files': { detail: () => ({ screen: 'bandFiles' }) },
  'the plan': { detail: () => ({ screen: 'plan' }) },
  'a new gig': { detail: () => ({ screen: 'newGig' }) },
  'song suggestions': { detail: () => ({ screen: 'songSuggestions' }), backs: 2 },
  'a quote': { detail: (i) => ({ screen: 'quotes', quoteId: i.quote }), backs: 2 },
  'a gig': { detail: (i) => ({ screen: 'event', eventId: i.gig }), shows: (app) => eventDetail(app).filter({ hasText: SEED.wedding }) },
  'a chat': { detail: (i) => ({ screen: 'chat', chatId: i.chat }) },
  'how they plug in': { detail: () => ({ screen: 'plugIn' }), backs: 2 },
};

const doc = (app: App) => vis(app.page.getByTestId('doc-detail').or(app.page.locator('.bw-sheet'))).last();
/** A row that isn't the first: two columns open that one by themselves. */
const FROM: Record<string, { open: (app: App) => Promise<void>; page: (app: App) => Locator; scrolls: string }> = {
  'a song': {
    open: async (app) => {
      await openRepertoire(app);
      await openSong(app, 'Ferry Lights');
    },
    page: (app) => songPage(app).last(),
    scrolls: '[data-song-body]',
  },
  'a member': {
    open: async (app) => {
      await openHubPage(app, 'Members');
      await app.page.getByTestId('member-row').nth(2).locator('button').first().click();
    },
    page: (app) => vis(app.page.locator('.bw-member-detail')).last(),
    scrolls: '.bw-member-detail',
  },
  'a gear item': {
    open: async (app) => {
      await openHubPage(app, 'Gear');
      await vis(app.page.locator('[data-hub-row]')).nth(2).click();
    },
    page: (app) => vis(app.page.locator('.bw-gear-item-detail').or(app.page.locator('.bw-sheet'))).last(),
    scrolls: '.bw-gear-item-detail, .bw-sheet [data-left-scroll]',
  },
  'a document': {
    open: async (app) => {
      await openHubPage(app, 'Contracts & docs');
      await vis(app.page.getByTestId('contracts-hub').getByRole('listitem')).nth(1).getByRole('heading').click();
    },
    page: doc,
    scrolls: '[data-testid="doc-detail"]',
  },
};

/** What is open, by name, and where it is scrolled to; null while something covers it. */
const seen = async (app: App, from: (typeof FROM)[string]) => {
  const page = from.page(app);
  const front = await page
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 3);
      return !!hit && el.contains(hit);
    }, undefined, { timeout: 1500 })
    .catch(() => false);
  if (!front) return null;
  const name = await page.getAttribute('aria-label', { timeout: 1500 }).catch(() => null) ?? (await page.getByRole('heading').first().textContent({ timeout: 1500 }).catch(() => null));
  const at = await vis(app.page.locator(from.scrolls)).last().evaluate((e) => Math.round(e.scrollTop / 8), undefined, { timeout: 1500 }).catch(() => 0);
  return { name, at };
};

async function goAndBack(app: App, what: string, names: string[]) {
  test.setTimeout(240_000);
  const from = FROM[what];
  const i = await idsOf(app);
  await from.open(app);
  await app.settle();
  await expect(from.page(app)).toBeVisible();
  await vis(app.page.locator(from.scrolls)).last().evaluate((e) => e.scrollTo(0, 160), undefined, { timeout: 1500 }).catch(() => undefined);
  await app.settle();
  const was = await seen(app, from);
  expect(was?.name).toBeTruthy();
  const lost: Record<string, unknown> = {};
  // One after the other on the same page: each finds it as the one before left it.
  for (const name of names) {
    await push(app, TO[name].detail(i));
    if (TO[name].shows) await expect(TO[name].shows(app)).toBeVisible();
    await app.settle();
    let now = await seen(app, from);
    // Two columns, asked for the list the person is beside: both are on screen already, nothing opened.
    if (JSON.stringify(now) === JSON.stringify(was)) continue;
    for (let n = 0; n < (TO[name].backs ?? 1); n++) {
      await systemBack(app);
      await app.settle();
      now = await seen(app, from);
      if (JSON.stringify(now) === JSON.stringify(was)) break;
    }
    const there = await expect.poll(() => seen(app, from), { timeout: 5000 }).toEqual(was).then(() => true, () => false);
    if (there) continue;
    lost[name] = await seen(app, from);
    break;
  }
  expect(lost, `${what}: ${JSON.stringify(was)}`).toEqual({});
}

const ALL = Object.keys(TO);
test('@smoke @desktop a song open, a notification, Back: the same song, where it was', async ({ app }) => goAndBack(app, 'a song', ALL));
test('@smoke @desktop a member open, a notification, Back: the same person, where they were', async ({ app }) => goAndBack(app, 'a member', ALL));
for (const what of ['a gear item', 'a document'])
  test(`@smoke @desktop ${what} open, a notification, Back: it is there`, async ({ app }) => goAndBack(app, what, ['members', 'sub gigs', 'a gig']));
