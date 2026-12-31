import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import type { NotificationTarget } from '../../src/lib/notificationRouting';
import { keepEditing, question, setReadFaults, setWriteFaults } from '../support/b2';
import { escapeRe, eventDetail, openCreate, openEvent, openEventOptions, pickGigDate, quoteTitle, SEED, systemBack } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';
import { NOTICE, withNotice } from '../support/notices';
import { FOCUS, liveDialog, openLive, openWithFocusSongs, type SeedNote } from '../support/live';
import { openRepertoire, openSong, openSongEditor, playOnPage } from '../support/songs';
import { serveTrack } from '../support/practice';

/**
 * A page opened by a notification is in front of whatever is on screen: every
 * destination over every screen that can be on top. DESTINATIONS is typed on
 * the app's own list (NotificationTarget): a new one without a row here
 * doesn't compile (pnpm e2e:typecheck). Back then returns to where the user was.
 */

interface Ids { rooftop: string; wedding: string; chat: string; otherChat: string; poll: string; quote: string; notice: string }
interface Destination { detail: (i: Ids) => Record<string, unknown>; page: (app: App) => Locator; /** Backs to where the user was (1: the page; 2: a sheet or form over its own page). */ backs?: 1 | 2 }

const LATE_QUOTE = 'Harbor Lights Gala';
const LATE_QUOTE_ID = '100003e7-0000-4000-8000-000000000999';
const vis = (l: Locator) => l.filter({ visible: true });
const hub = (app: App, title: string) =>
  vis(app.page.locator('.bw-pane-hub, .bw-hub-shell').filter({ has: app.page.getByRole('heading', { name: app.t(title) }) })).last();
const home = (app: App) => vis(app.page.locator('.bw-pane-main')).filter({ hasText: 'Velvet Static' }).last();
const bandFiles = (app: App) => vis(app.page.getByRole('dialog', { name: app.t('Band files'), exact: true })).last();
const calendar = (app: App) => vis(app.page.locator('.bw-pane-main').filter({ has: app.page.getByRole('heading', { name: app.t('Calendar') }) })).last();

const DESTINATIONS: Record<NotificationTarget['screen'] | 'notice' | 'newGig', Destination[]> = {
  chat: [{ detail: (i) => ({ chatId: i.chat }), page: (app) => vis(app.page.locator('.bw-chat-detail')).filter({ hasText: /Velvet Static/i }).last() }],
  event: [
    { detail: (i) => ({ eventId: i.rooftop }), page: (app) => eventDetail(app).filter({ hasText: SEED.gigToday }) },
    { detail: () => ({}), page: calendar },
  ],
  poll: [{ detail: (i) => ({ pollId: i.poll }), page: (app) => vis(app.page.getByRole('dialog')).filter({ hasText: SEED.poll }).last() }],
  quotes: [
    { detail: () => ({}), page: (app) => hub(app, 'Quotes') },
    { detail: (i) => ({ quoteId: i.quote }), page: (app) => vis(app.page.locator('.bw-pane-detail')).filter({ hasText: /40th birthday party/i }).last(), backs: 2 },
  ],
  finance: [{ detail: () => ({}), page: (app) => vis(app.page.getByTestId('money-flow')).or(hub(app, 'Money flow')).last() }],
  // The seed has no invitation: "This invite expired" shows, in front of everything, and the first Back closes it (walk L1).
  invites: [{ detail: () => ({}), page: (app) => vis(app.page.getByRole('dialog', { name: app.t('This invite expired') })).last(), backs: 2 }],
  bandMembers: [{ detail: () => ({}), page: (app) => vis(app.page.locator('.bw-pane-hub, .bw-hub-shell')).filter({ hasText: SEED.members[0] }).last() }],
  repertoire: [{ detail: () => ({}), page: (app) => hub(app, 'Repertoire') }],
  songSuggestions: [{ detail: () => ({}), page: (app) => vis(app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true })).last(), backs: 2 }],
  deputyGigs: [{ detail: () => ({}), page: (app) => vis(app.page.locator('.bw-pane-hub, .bw-hub-shell')).filter({ hasText: app.t('Sub gigs') }).last() }],
  bandFiles: [{ detail: () => ({}), page: bandFiles }],
  plan: [{ detail: () => ({}), page: (app) => vis(app.page.locator('.bw-pane-hub, .bw-pane-detail, .fixed.inset-0').filter({ has: app.page.getByTestId('plan-section') })).last() }],
  home: [{ detail: () => ({}), page: home }],
  // How they plug in: the band's input list over Riders & stage.
  plugIn: [{ detail: () => ({}), page: (app) => vis(app.page.getByTestId('plug-ins')).last(), backs: 2 }],
  notice: [{ detail: (i) => ({ noticeId: i.notice }), page: (app) => vis(app.page.locator('.bw-pane-detail')).filter({ hasText: NOTICE }).last(), backs: 2 }],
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
  return { rooftop: event(SEED.gigToday), wedding: event(SEED.wedding), chat: db.chats[0].id, otherChat: db.chats[1].id, poll: db.rehearsal_polls[0].id, quote: db.quotes[0].id, notice: db.notifications[0].id };
};

/** What a finger meets belongs to the page: across the middle of it, so also a hub's list with a page open beside it. */
const inFront = (page: Locator): Promise<boolean> =>
  page
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      const [left, right, top, bottom] = [Math.max(0, r.left), Math.min(innerWidth, r.right), Math.max(0, r.top), Math.min(innerHeight, r.bottom)];
      return [0.5, 0.3, 0.15, 0.7, 0.85].some((x) => {
        const hit = document.elementFromPoint(left + (right - left) * x, (top + bottom) / 2);
        return !!hit && el.contains(hit);
      });
    }, undefined, { timeout: 1500 })
    .catch(() => false);

const NOTES: SeedNote[] = FOCUS.slice(0, 2).map((song, n) => ({ id: `20000000-0000-4000-8000-000000000b0${n}`, song, preset: 'tempo', forMe: true, byOther: true, daysBefore: 7 }));

type Open = (app: App, i: Ids, dest: Record<string, unknown>) => Promise<unknown>;
const over = async (app: App, dest: Record<string, unknown>, top: Record<string, unknown>, page: Locator) => {
  await push(app, dest);
  await app.settle();
  await push(app, top);
  await expect.poll(() => inFront(page), { message: 'the page over it is in front', timeout: 8000 }).toBe(true);
  await app.settle();
};
const SCREENS: Record<string, Open> = {
  'a gig': (app) => openEvent(app, SEED.wedding),
  'a gig over that same page': (app, i, d) => over(app, d, { screen: 'event', eventId: i.wedding }, eventDetail(app).filter({ hasText: SEED.wedding })),
  'a chat over that same page': (app, i, d) => over(app, d, { screen: 'chat', chatId: i.otherChat }, vis(app.page.locator('.bw-chat-detail')).last()),
  'the Settings hub': (app) => openHub(app),
  'the Inbox': async (app) => {
    // Looked at in an earlier round, they leave the bell's number: with nothing new it is only "Notifications".
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(, \\d|$)`) }).filter({ visible: true }).first().click();
    await app.settle();
  },
  'the Create menu': (app) => app.tab('Create'),
  'a gig’s Options': async (app) => { await openEvent(app, SEED.wedding); await openEventOptions(app); },
  'a song': async (app) => { await openRepertoire(app); await openSong(app, 'Ferry Lights'); },
  // The song plays on its page (Practice, the reader over it, before 2.0).
  'a song playing': async (app) => {
    await serveTrack(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await playOnPage(app);
    await app.settle();
  },
  'the song editor': async (app) => {
    await openRepertoire(app);
    await openSongEditor(app, 'Paper Boats');
  },
  Live: async (app) => { await openEvent(app, SEED.gigToday); await openLive(app, SEED.gigToday); },
  'the chord editor': async (app) => {
    await openRepertoire(app);
    await openSongEditor(app, 'Ferry Lights', 'Chords');
  },
  'a quote': async (app, i) => { await push(app, { screen: 'quotes', quoteId: i.quote }); await app.settle(); },
  'Band files': (app) => openHubPage(app, 'Band files'),
  'To practice': async (app) => {
    const more = app.page.getByTestId('your-turn').getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
    if (await more.isVisible()) await more.click();
    await app.page.getByRole('button', { name: `${app.t('See all')}: ${app.t('To practice')}` }).click();
    await app.settle();
  },
};

/** Where Back must return, for the screens that are a place of their own (not a sheet or a form). */
const ORIGIN: Record<string, (app: App) => Locator> = {
  'a gig': (app) => eventDetail(app).filter({ hasText: SEED.wedding }),
  'a gig over that same page': (app) => eventDetail(app).filter({ hasText: SEED.wedding }),
  'a chat over that same page': (app) => vis(app.page.locator('.bw-chat-detail')).last(),
  'Band files': bandFiles,
  'To practice': (app) => vis(app.page.locator('.bw-pane-hub, .bw-pane-detail').filter({ has: app.page.getByRole('heading', { name: app.t('To practice') }) })).last(),
  'a quote': (app) => vis(app.page.locator('.bw-pane-detail')).filter({ hasText: /40th birthday party/i }).last(),
  Live: (app) => eventDetail(app).filter({ hasText: SEED.gigToday }),
};

const leaveLive = (app: App) => app.page.getByRole('dialog', { name: app.t('Leave Live?') }).last();

async function everyNotification(app: App, screen: string, open: Open, rows: typeof ROWS) {
  await withNotice(app);
  if (screen === 'To practice') await openWithFocusSongs(app, undefined, NOTES);
  const i = await idsOf(app);
  const behind: string[] = [];
  const lost: string[] = [];
  for (const row of rows) {
    const detail = { screen: row.screen, ...row.detail(i) };
    await app.page.reload();
    await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await app.settle();
    await open(app, i, detail);
    await push(app, detail);
    if (screen === 'Live') await leaveLive(app).getByRole('button', { name: app.t('Leave'), exact: true }).click();
    // Ten seconds: on CI's iPad (WebKit, three workers) the new gig form once took more than five after the reload.
    const shown = await expect.poll(() => inFront(row.page(app)), { timeout: 10_000 }).toBe(true).then(() => true, () => false);
    if (!shown) {
      behind.push(row.name);
      continue;
    }
    const origin = ORIGIN[screen]?.(app);
    // Live: the gig is both the page asked for and where Back returns.
    if (!origin || (screen === 'Live' && row.name === 'event')) continue;
    await app.settle();
    // Two columns, a page over that same page: it was beside, and both are on screen.
    if (screen.includes('same page') && (await inFront(origin))) continue;
    let back = false;
    const backs = row.backs ?? 1;
    for (let n = 0; n < backs && !back; n++) {
      await systemBack(app);
      // The last Back waits longer: one look alone takes 1.5 s, and over 2 s on a slow runner (merge queue 12-22).
      back = await expect.poll(() => inFront(origin), { timeout: n === backs - 1 ? 8000 : 2500 }).toBe(true).then(() => true, () => false);
    }
    if (!back) lost.push(row.name);
  }
  // All of them at once: which destinations stay behind this screen, and from which Back goes elsewhere.
  expect({ behind, lost }, screen).toEqual({ behind: [], lost: [] });
}

/** The book Duo: the screens that lie over its two columns, or use both (the others are the same page as on a tablet). */
const BOOK = ['a gig', 'a gig over that same page', 'a chat over that same page', 'the Settings hub', 'a quote', 'Live', 'Band files', 'To practice'];
/** Two tests a screen: each row starts the app again, and all of them over Live took five minutes on a slow runner (CI 12-21). */
const HALF = Math.ceil(ROWS.length / 2);
const HALVES = { 'first half': ROWS.slice(0, HALF), 'second half': ROWS.slice(HALF) };
for (const [screen, open] of Object.entries(SCREENS))
  for (const [half, rows] of Object.entries(HALVES))
    for (const tag of BOOK.includes(screen) ? ['', ' @duo-book'] : [''])
      test(`every notification opens in front of ${screen}, and Back returns there (${half})${tag}`, async ({ app }) => {
        test.setTimeout(300_000);
        await everyNotification(app, screen, open, rows);
      });

/** A notification about a quote newer than the list: the list opens, and the quote only once it is read, when the test says (`land`). */
async function askForLateQuote(app: App, i: Ids): Promise<{ land: () => Promise<void> }> {
  // The demo's slow answer is a timer of 1.5 s: a slow runner would lose a race with it.
  await app.page.evaluate(() => {
    const w = window as unknown as { __land?: () => void; __asked?: () => boolean };
    const real = window.setTimeout.bind(window) as (...a: unknown[]) => number;
    const clear = window.clearTimeout.bind(window);
    let held: Map<number, () => void> | null = new Map();
    w.__asked = () => !!held?.size;
    w.__land = () => { const go = [...(held ?? [])]; held = null; go.forEach(([id, f]) => { clear(id); f(); }); };
    window.setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (ms !== 1500 || !held) return real(fn, ms, ...rest);
      const id = real(() => undefined, 600_000);
      held.set(id, fn);
      return id;
    }) as unknown as typeof window.setTimeout;
    // Another timer of 1.5 s cancelled meanwhile stays cancelled.
    window.clearTimeout = ((id?: number) => { if (id !== undefined) held?.delete(id); clear(id); }) as typeof window.clearTimeout;
  });
  await app.page.evaluate(({ from, id, name }) => {
    const db = (window as unknown as { __bwDemoDb: () => { quotes: Array<Record<string, unknown>> } }).__bwDemoDb();
    db.quotes.push({ ...db.quotes.find((q) => q.id === from)!, id, event_name: name, quote_number: 'Q-2026-0099' });
  }, { from: i.quote, id: LATE_QUOTE_ID, name: LATE_QUOTE });
  await setReadFaults(app, { quotes: 'slow' });
  await push(app, { screen: 'quotes', quoteId: LATE_QUOTE_ID });
  await expect(DESTINATIONS.quotes[0].page(app), 'the list, the quote not read yet').toBeVisible();
  // Asked for before it is let go: a read made after that would take its 1.5 s.
  await app.page.waitForFunction(() => (window as unknown as { __asked: () => boolean }).__asked());
  return { land: () => app.page.evaluate(() => (window as unknown as { __land: () => void }).__land()) };
}

/** A quote newer than the list is read first, then opens: a gig tapped meanwhile was left behind it. */
for (const tag of ['', ' @duo-book'])
  test(`a quote still loading never covers the gig tapped after it, and Back shows it${tag}`, async ({ app }) => {
    const i = await idsOf(app);
    const wedding = eventDetail(app).filter({ hasText: SEED.wedding });
    const late = vis(app.page.locator('.bw-pane-detail')).filter({ hasText: LATE_QUOTE }).last();
    const { land } = await askForLateQuote(app, i);
    expect(await late.count(), 'the quote is not open yet').toBe(0);
    await push(app, { screen: 'event', eventId: i.wedding });
    await expect(wedding).toBeVisible();
    await land();
    await app.page.waitForTimeout(3000);
    expect(await inFront(wedding), 'the quote is read: the gig is still in front').toBe(true);
    await systemBack(app);
    await expect.poll(() => inFront(late), { message: 'Back: the quote', timeout: 6000 }).toBe(true);
  });

/** The same slow quote, with a new quote started while it is read: it opened over the form, without a word. */
for (const tag of ['', ' @duo-book'])
  test(`a quote still loading never covers a new quote started meanwhile: the app asks${tag}`, async ({ app }) => {
    const i = await idsOf(app);
    const form = vis(app.page.locator('[data-wizard-type=quote]')).last();
    const late = vis(app.page.locator('.bw-pane-detail')).filter({ hasText: LATE_QUOTE }).last();
    const ask = app.page.getByRole('dialog', { name: app.t('Open another quote?') });
    const { land } = await askForLateQuote(app, i);
    // In the list's header; on the Duo, in the rail.
    await vis(app.page.getByRole('button', { name: app.t('New quote'), exact: true })).first().click();
    await expect(form).toBeVisible();
    expect(await late.count(), 'the quote is not open yet').toBe(0);
    const title = await quoteTitle(app);
    await title.fill('Pier 40 Holiday Party');
    await land();
    await expect(ask, 'the quote is read: the app asks').toBeVisible();
    await app.settle();
    await ask.getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
    await expect(ask).toBeHidden();
    await app.settle();
    expect(await inFront(form), 'the form is still in front').toBe(true);
    await expect(title).toHaveValue('Pier 40 Holiday Party');
  });

/** One notification after another, and the ways to close what they opened (review 12-21). */
for (const tag of ['', ' @duo-book'])
  test(`notifications one after the other: nothing stays behind, and closing returns to where the user was${tag}`, async ({ app }) => {
    test.setTimeout(300_000);
    await withNotice(app);
    await openWithFocusSongs(app, undefined, NOTES);
    const i = await idsOf(app);
    const wedding = eventDetail(app).filter({ hasText: SEED.wedding });
    const [quote] = DESTINATIONS.quotes.slice(1), [suggestions] = DESTINATIONS.songSuggestions;
    const front = (page: Locator, what: string) => expect.poll(() => inFront(page), { message: what, timeout: 6000 }).toBe(true);
    const start = async (screen?: string) => {
      await app.page.reload();
      await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
      await app.settle();
      if (screen) await SCREENS[screen](app, i, {});
    };
    const tap = async (detail: Record<string, unknown>, page: Locator, what: string) => { await push(app, detail); await front(page, what); await app.settle(); };
    const gig = { screen: 'event', eventId: i.wedding };

    await start('a quote');
    await tap({ ...gig, notificationId: i.notice }, wedding, 'a gig over a quote');
    await expect.poll(async () => ((await app.readDb()).notifications as Array<{ id: string; read: boolean }>).find((n) => n.id === i.notice)!.read, { message: 'read once its gig is open' }).toBe(true);
    await tap({ screen: 'quotes', quoteId: i.quote }, quote.page(app), 'that quote again');

    await start();
    await tap({ screen: 'repertoire' }, DESTINATIONS.repertoire[0].page(app), 'the repertoire');
    await tap(gig, wedding, 'a gig over the repertoire');
    await tap({ screen: 'songSuggestions' }, suggestions.page(app), 'the suggestions');
    await tap(gig, wedding, 'that gig again');
    await systemBack(app);
    await front(suggestions.page(app), 'Back: the suggestions');

    await start('To practice');
    await tap(gig, wedding, 'a gig over To practice');
    await tap({ screen: 'chat', chatId: i.otherChat }, vis(app.page.locator('.bw-chat-detail')).last(), 'a chat over that gig');
    await systemBack(app);
    await front(wedding, 'Back: the gig');
    await systemBack(app);
    await front(ORIGIN['To practice'](app), 'Back: To practice');
    await tap({ screen: 'event' }, calendar(app), 'the calendar over To practice');
    await app.tab('Home');
    await app.page.waitForTimeout(1000);
    await expect(ORIGIN['To practice'](app), 'the menu opens Home, not To practice').toHaveCount(0);

    await start('a gig');
    await tap({ screen: 'bandFiles' }, bandFiles(app), 'Band files over a gig');
    await bandFiles(app).getByRole('button', { name: /^(Back|Go back)/ }).first().or(vis(app.page.getByRole('button', { name: app.t('Back'), exact: true }))).first().click();
    await front(wedding, 'its own arrow: the gig');

    // Tapped while a new gig is being saved (#760): it waits for the save, with no question, then opens; Back is Home.
    await start();
    await openCreate(app, 'New gig');
    await pickGigDate(app);
    const events = (await app.readDb()).events.length;
    await setWriteFaults(app, { 'events.insert': 'slow' });
    await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
    await push(app, gig);
    await expect.poll(async () => {
      expect(await question(app, 'Save as a draft?').count(), 'no question while it saves').toBe(0);
      // The save goes first: the gig tapped is never there before the new one is saved.
      const there = await inFront(wedding);
      if (there) expect((await app.readDb()).events.length, 'the new gig is saved').toBe(events + 1);
      return there;
    }, { message: 'the gig tapped during the save', timeout: 20_000 }).toBe(true);
    await setWriteFaults(app, {});
    await app.settle();
    await systemBack(app);
    await front(home(app), 'Back: Home');

    // Its lineup is refused after the form closed: said there, with Open, and the chat tapped meanwhile stays in front.
    await start();
    await openCreate(app, 'New gig');
    await pickGigDate(app);
    await app.page.evaluate(() => localStorage.setItem('bw-e2e-rpc-faults', JSON.stringify({ bw_save_event_lineup: 'fail' })));
    const chat = vis(app.page.locator('.bw-chat-detail')).last();
    await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Create gig')), 'i') }).filter({ visible: true }).last().click();
    await push(app, { screen: 'chat', chatId: i.otherChat });
    await expect(app.page.locator('.bw-toast').filter({ hasText: app.t('Event created, but not everything was saved or sent.') }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
    await app.page.waitForTimeout(1500);
    expect(await inFront(chat), 'the chat stays in front of the gig saved in part').toBe(true);
    await app.page.evaluate(() => localStorage.removeItem('bw-e2e-rpc-faults'));
  });

/** Riders & stage opens its band rider and input list as sheets over itself: a notice opens in front of them too. */
test('a notification over the band rider opens in front of it', async ({ app }) => {
  const i = await idsOf(app);
  await openHubPage(app, 'Riders & stage');
  await app.page.getByTestId('band-riders').getByRole('button', { name: new RegExp(`^${app.t('Band rider')}`) }).click();
  await app.settle();
  await push(app, { screen: 'event', eventId: i.wedding });
  await expect.poll(() => inFront(eventDetail(app).filter({ hasText: SEED.wedding })), { message: 'the gig is in front' }).toBe(true);
});

test('Live: every notification asks; Stay keeps Live as it is and leaves it unread, Leave reads it', async ({ app }) => {
  test.setTimeout(120_000);
  await withNotice(app);
  const i = await idsOf(app);
  await openEvent(app, SEED.gigToday);
  await openLive(app, SEED.gigToday);
  const read = async () => ((await app.readDb()).notifications as Array<{ id: string; read: boolean }>).find((n) => n.id === i.notice)!.read;
  for (const row of ROWS) {
    await push(app, { screen: row.screen, ...row.detail(i), notificationId: i.notice });
    await expect(leaveLive(app), row.name).toBeVisible();
    await expect(leaveLive(app)).toContainText(app.t('You can open it again from the gig.'));
    await leaveLive(app).getByRole('button', { name: app.t('Stay'), exact: true }).click();
    await expect(leaveLive(app)).toBeHidden();
    expect(await inFront(liveDialog(app, SEED.gigToday)), row.name).toBe(true);
  }
  expect(await read()).toBe(false);
  await push(app, { screen: 'finance', notificationId: i.notice });
  await leaveLive(app).getByRole('button', { name: app.t('Leave'), exact: true }).click();
  await expect.poll(() => inFront(DESTINATIONS.finance[0].page(app))).toBe(true);
  await expect.poll(read).toBe(true);
});

test('the last tap wins: a gig still loading never lands over the page tapped after it', async ({ app }) => {
  const i = await idsOf(app);
  for (const [event, last] of [[i.wedding, 'finance'], [i.wedding, 'home'], ['00000000-0000-4000-8000-00000000dead', 'home']] as const) {
    const row = ROWS.find((r) => r.name === last)!;
    await push(app, { screen: 'event', eventId: event });
    await push(app, { screen: last });
    await app.page.waitForTimeout(2500);
    expect(await inFront(row.page(app)), `${event} then ${last}`).toBe(true);
    await expect(eventDetail(app).filter({ hasText: SEED.wedding })).toHaveCount(0);
    // Money is a page announced as a dialog (2.0): no sheet over it.
    await expect(app.page.locator('[role="dialog"]:not([data-bw-page])')).toHaveCount(0);
  }
});

const FORMS: Record<string, { title: string; open: (app: App) => Promise<Locator> }> = {
  'a personal gig': {
    title: 'Save as a draft?',
    open: async (app) => {
      await openCreate(app, 'New personal gig');
      return app.page.getByPlaceholder(app.t('e.g. Solo acoustic set @ The Blue Room'), { exact: true });
    },
  },
  'a song': {
    title: 'Save your changes?',
    open: async (app) => {
      await SCREENS['the song editor'](app, {} as Ids, {});
      return app.page.getByTestId('song-editor').filter({ visible: true }).getByRole('textbox', { name: app.t('Title') }).first();
    },
  },
};
for (const [form, { title, open }] of Object.entries(FORMS))
  test(`text typed in ${form} asks first, and Keep editing opens nothing, for every notification`, async ({ app }) => {
    test.setTimeout(120_000);
    await withNotice(app);
    const i = await idsOf(app);
    const field = await open(app);
    await field.fill('Hudson Yards solo set');
    for (const row of ROWS) {
      await push(app, { screen: row.screen, ...row.detail(i) });
      const q = question(app, title);
      await expect(q, row.name).toBeVisible();
      await keepEditing(app, q);
      await expect(field, row.name).toHaveValue('Hudson Yards solo set');
    }
  });
