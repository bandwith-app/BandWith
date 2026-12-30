import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import type { SpotKind } from '../../src/lib/spotlight';
import { pushTarget } from '../../src/lib/notificationRouting';
import { setReadFaults } from '../support/b2';
import { escapeRe, eventDetail, openCreate, openEvent, SEED, systemBack } from '../support/flows';
import { openLive } from '../support/live';
import { caseShot, serveTrack } from '../support/practice';
import { openRepertoire, openSong, pagePlay, playOnPage, songPage, transport } from '../support/songs';
import { expectSpot, noticeRead, seedNotice, tapInbox, tapPush, type Notice } from '../support/spot';
import { waitingInvite } from '../support/launchAsk';

/**
 * A notification opens the exact spot, lit (owner, Dec 22): every type that has one, from the
 * Inbox and from a push, on every device. The spot is in view, under nothing, off the fold, lit and
 * focused; what it is for works at once; Back returns to where the person was.
 * SPOTS is typed on the app's own list of kinds: a new kind without a row here doesn't compile.
 */

interface Ids { band: string; me: string; marta: string; sam: string; rooftop: string; wedding: string; jazz: string; weekly: string; weeklyDay: string; song: string; setlist: string; gala: string; weddingQuote: string; deposit: string; sub: string; todo: string; weeklyTodo: string; file: string; request: string }
interface Row {
  name: string;
  notice: (i: Ids) => Notice;
  /** What the lit element says. */
  says: RegExp;
  /** Only a member of the band gets it (the demo person is its admin otherwise). */
  member?: true;
  /** What the spot is for, done right there. */
  act?: (app: App, spot: Locator) => Promise<void>;
}

const TODO = 'Bring the spare snare';
const SONG = 'Ferry Lights';
const FILE = 'Rider 2027.pdf';
const uid = (n: number) => `20000000-0000-4000-8000-0000000005${String(n).padStart(2, '0')}`;

const SPOTS: Record<Exclude<SpotKind, 'readiness'>, Row[]> = {
  todo: [
    {
      name: 'a to-do of a gig', says: new RegExp(TODO),
      notice: (i) => ({ type: 'task_assigned', data: { kind: 'task', task_id: i.todo, event_id: i.wedding, task_title: TODO } }),
      act: async (app, spot) => {
        await spot.getByRole('checkbox').or(spot.and(app.page.getByRole('checkbox'))).or(spot.getByRole('button', { name: new RegExp(TODO) })).first().click();
        await expect.poll(async () => (await app.readDb()).rehearsal_tasks.find((t) => t.title === TODO)?.is_completed).toBe(true);
      },
    },
    { name: 'a to-do of a rehearsal', says: /in-ear mixer/, notice: (i) => ({ type: 'task_assigned', data: { kind: 'task', task_id: i.weeklyTodo, event_id: i.weekly } }) },
  ],
  setlist: [
    { name: 'the setlist of a gig', says: /Wedding|songs/i, notice: (i) => ({ type: 'setlist_updated', data: { kind: 'summary', setlist_id: i.setlist, event_id: i.wedding, added: 2 } }) },
    { name: 'a setlist of the library', says: /Wedding — dinner \+ party/i, notice: (i) => ({ type: 'setlist_updated', data: { kind: 'summary', setlist_id: i.setlist, added: 2 } }) },
  ],
  song: [
    { name: 'a song changed', says: /./, notice: (i) => ({ type: 'song_updated', data: { kind: 'summary', song_id: i.song, fields: ['key'] } }) },
    { name: 'a song added', says: new RegExp(SONG, 'i'), notice: (i) => ({ type: 'song_added', data: { song_id: i.song } }) },
  ],
  answer: [
    {
      name: 'an invitation', says: /i can.t/i, notice: (i) => ({ type: 'event_invite', data: { event_id: i.jazz } }),
      act: async (app, spot) => {
        // From the Inbox too it is answered on the gig's own page, in one tap (2.0).
        await spot.getByRole('button', { name: app.t("I'm free"), exact: true }).click();
        const i = await idsOf(app);
        await expect.poll(async () => (await app.readDb()).event_members.find((m) => m.event_id === i.jazz && m.user_id === i.me)?.status).toBe('confirmed');
      },
    },
  ],
  lineup: [
    { name: 'an answer', says: /Marta/, notice: (i) => ({ type: 'event_confirmed', data: { event_id: i.wedding, response: 'confirmed', member_name: 'Marta C.', member_user_id: i.marta } }) },
    { name: 'someone who can’t make it', says: /Marta/, notice: (i) => ({ type: 'member_dropped_out', data: { event_id: i.wedding, response: 'declined', member_name: 'Marta C.', member_user_id: i.marta } }) },
    { name: 'an answer written before Dec 22, with no id', says: /Marta[\s\S]*Sam|Sam[\s\S]*Marta/, notice: (i) => ({ type: 'event_confirmed', data: { event_id: i.wedding, response: 'confirmed', member_name: 'Marta C.' } }) },
    { name: 'a clash of dates', says: /Sam/, notice: (i) => ({ type: 'event_update', data: { kind: 'schedule_conflict', event_id: i.wedding, conflict_user_id: i.sam } }) },
  ],
  sub: [{ name: 'a sub’s answer', says: /Ivo/, notice: (i) => ({ type: 'deputy_reply', data: { event_id: i.wedding, deputy_request_id: i.sub, deputy_name: 'Ivo M.', answer: 'available' } }) }],
  // A sub's own page: the one gig of the other band they were asked for.
  request: [{ name: 'asked to sub', says: /Brunch/i, notice: (i) => ({ type: 'deputy_request', data: { deputy_request_id: i.request } }) }],
  details: [{ name: 'a gig’s new time and place', says: /Glenwood|8:30|20:30/, notice: (i) => ({ type: 'event_update', data: { event_id: i.wedding, changes: ['time', 'venue'] } }) }],
  notes: [{ name: 'new notes for the band', says: /Ask for the venue manager at the door/, notice: (i) => ({ type: 'event_update', data: { kind: 'details', event_id: i.rooftop, details: ['notes'] } }) }],
  sessionNotes: [{ name: 'the summary of a rehearsal', says: /slower/i, notice: (i) => ({ type: 'rehearsal_notes_added', data: { kind: 'summary', event_id: i.weekly, occurrence_date: i.weeklyDay } }) }],
  rider: [{ name: 'the venue’s answer to the rider', says: /Dana|Approved by/i, notice: (i) => ({ type: 'event_update', data: { kind: 'rider_answer', event_id: i.wedding, answer: 'ok' } }) }],
  stage: [{ name: 'you are the stage manager', says: /playback/i, notice: (i) => ({ type: 'event_update', data: { kind: 'stage_manager', event_id: i.wedding } }) }],
  fee: [
    { name: 'my fee changed', says: /your fee|received/i, member: true, notice: (i) => ({ type: 'fee_changed', data: { kind: 'fee_changed', event_id: i.wedding } }) },
    {
      name: 'my pay was sent', says: /received/i, member: true, notice: (i) => ({ type: 'fee_changed', data: { kind: 'payout_sent', event_id: i.wedding } }),
      act: async (app, spot) => {
        await spot.getByRole('button', { name: /received/i }).or(spot.and(app.page.getByRole('button', { name: /received/i }))).first().click();
        const i = await idsOf(app);
        await expect.poll(async () => !!(await app.readDb()).event_members.find((m) => m.event_id === i.wedding && m.user_id === i.me)?.received_at).toBe(true);
      },
    },
  ],
  payout: [{ name: 'a musician’s pay is missing', says: /Sam/, notice: (i) => ({ type: 'fee_changed', data: { kind: 'payout_flagged', event_id: i.wedding, user_id: i.sam } }) }],
  transaction: [{ name: 'a payment came in', says: /Wedding deposit/, notice: (i) => ({ type: 'payment_received', data: { event_id: i.wedding, transaction_id: i.deposit, amount: 960, currency: 'USD' } }) }],
  quote: [
    { name: 'a quote accepted', says: /accepted/i, notice: (i) => ({ type: 'quote_accepted', data: { quote_id: i.weddingQuote } }) },
    { name: 'a client’s message', says: /DJ set/, notice: (i) => ({ type: 'quote_message', data: { quote_id: i.gala } }) },
    { name: 'a quote seen', says: /view|seen|opened/i, notice: (i) => ({ type: 'quote_viewed', data: { quote_id: i.gala } }) },
  ],
  files: [{ name: 'new band files', says: new RegExp(escapeRe(FILE)), notice: (i) => ({ type: 'band_files_added', data: { kind: 'band_files', files: [{ id: i.file, name: FILE }] } }) }],
  member: [{ name: 'someone joined', says: /Marta/, notice: (i) => ({ type: 'member_joined', data: { member_user_id: i.marta, member_name: 'Marta C.' } }) }],
};
const ROWS = Object.entries(SPOTS).flatMap(([kind, rows]) => rows.map((r) => ({ ...r, kind })));

/** Everything the notifications are about, in the demo band. */
const seedSpots = (app: App) =>
  app.editDb((db, { me }) => {
    const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!, weekly = db.events.find((e) => e.title === 'Weekly rehearsal')!;
    const at = new Date(Date.now() - 3_600_000).toISOString();
    const day = String(weekly.event_date).slice(0, 10), band = wedding.band_id;
    wedding.stage_manager_user_id = me;
    db.rehearsal_tasks.push({ ...db.rehearsal_tasks[1], id: uid(1), event_id: wedding.id, title: TODO, assigned_to: me, assignee_ids: [me], is_completed: false, status: 'pending' });
    db.band_files = [{ id: uid(2), band_id: band, name: FILE, mime: 'application/pdf', size: 48_000, ref: 'demo/rider.pdf', uploaded_by: me, created_at: at, updated_at: at }];
    Object.assign(db.event_members.find((m) => m.event_id === wedding.id && m.user_id === me)!, { paid_at: at, paid_method: 'zelle', received_at: null });
    db.rehearsal_sessions = [{
      id: uid(3), band_id: band, event_id: weekly.id, occurrence_date: day, started_at: at, paused_ms: 0, paused_at: null, ended_at: at, started_by: me,
      summary: { v: 1, durationS: 3600, played: [], total: 3 }, created_at: at, updated_at: at,
    }];
    db.rehearsal_notes = [{
      id: uid(4), band_id: band, event_id: weekly.id, occurrence_date: day, session_id: uid(3), song_id: null, song_title: null, preset: null, section: null,
      body: 'Take the ending slower', scope: 'band', status: 'open', marked_at_s: null, created_by: me, ok_by: null, ok_at: null, created_at: at, updated_at: at,
    }];
    db.rehearsal_note_assignees = [];
    // The seed's own invitation and poll open their pop-up over any page: they have a case of their own below.
    db.seed_notifications = db.notifications;
    db.notifications = [];
  });

const idsOf = async (app: App): Promise<Ids> => {
  const db = (await app.readDb()) as Record<string, Array<Record<string, string>>>;
  const of = (table: string, key: string, value: string) => db[table].find((r) => r[key] === value)!.id;
  const weekly = db.events.find((e) => e.title === 'Weekly rehearsal')!;
  return {
    band: weekly.band_id, me: of('profiles', 'full_name', 'Leo M.'), marta: of('profiles', 'full_name', 'Marta C.'), sam: of('profiles', 'full_name', 'Sam O.'),
    rooftop: of('events', 'title', SEED.gigToday), wedding: of('events', 'title', SEED.wedding), jazz: of('events', 'title', 'Jazz Club Night'), weekly: weekly.id, weeklyDay: weekly.event_date.slice(0, 10),
    song: of('songs', 'title', SONG), setlist: of('setlists', 'name', 'Wedding — dinner + party'), gala: of('quotes', 'event_name', 'Spring gala'), weddingQuote: of('quotes', 'event_name', SEED.wedding),
    deposit: of('transactions', 'title', 'Wedding deposit'), sub: db.deputy_requests.find((r) => r.deputy_name === 'Ivo M.' && r.event_id === of('events', 'title', SEED.wedding))!.id,
    todo: uid(1), weeklyTodo: of('rehearsal_tasks', 'title', 'Bring the new in-ear mixer'), file: uid(2), request: db.demo_deputy_gigs.find((g) => /brunch/i.test(g.event_title))!.id,
  };
};

/** What is lit now, with the words of the item: some pages light an element they found themselves (lightSpot), without data-spot. */
// A request's card beside its list carries its title as its name: the words stand in the header over it.
const spotOf = (app: App, row: { says: RegExp }): Locator => {
  const lit = app.page.locator('[data-spotlight]');
  return lit.filter({ hasText: row.says }).or(lit.and(app.page.getByRole('article', { name: row.says }))).filter({ visible: true }).first();
};
const withBand = (n: Notice, i: Ids): Notice => ({ ...n, data: { band_id: i.band, ...n.data } });
const home = (app: App) => app.page.locator('.bw-pane-main').filter({ hasText: 'Velvet Static', visible: true }).last();
/** A finger in the middle of it meets it, not a page over it. */
const inFront = (page: Locator) =>
  page.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2;
    return [0.5, 0.3, 0.7].some((x) => el.contains(document.elementFromPoint(r.left + r.width * x, y)));
  }, undefined, { timeout: 1500 }).catch(() => false);
/** Back (twice over a hub's own page) until where the person was. */
async function backTo(app: App, place: Locator, what: string) {
  for (let n = 0; n < 2; n++) {
    await systemBack(app);
    if (await expect.poll(() => inFront(place), { timeout: 2000 }).toBe(true).then(() => true, () => false)) return;
  }
  expect(await inFront(place), what).toBe(true);
}

/* Every type, from the Inbox and from a push (phone and tablet). */
for (const row of ROWS)
  test.describe(`${row.kind}: ${row.name}`, () => {
    test.use({ role: row.member ? 'member' : 'admin' });
    test('from the Inbox and from a push: in view, lit, focused; Back returns', async ({ app }) => {
      await seedSpots(app);
      const i = await idsOf(app);
      const n = withBand(row.notice(i), i);
      await seedNotice(app, n);
      await tapPush(app, n);
      await expectSpot(app, spotOf(app, row), 'from a push');
      // An invitation waits for its answer before it counts as read.
      if (row.kind !== 'answer') await expect.poll(() => noticeRead(app), { message: 'read' }).toBe(true);
      await app.settle();
      await backTo(app, home(app), 'Back from a push: Home');

      await seedNotice(app, n);
      await tapInbox(app, n);
      await expectSpot(app, spotOf(app, row), 'from the Inbox');
      // Its action works at once, also once the light is off.
      await row.act?.(app, spotOf(app, row).or(app.page.locator(`[data-spot="${row.kind}"]`).filter({ hasText: row.says, visible: true })).last());
    });
  });

/* Every distinct place on the other devices, a few at a time: under 30 s each on the Duo laptop. */
const byPlace = { gig: ['todo', 'setlist', 'lineup', 'sub'], 'gig (2)': ['answer', 'details', 'notes', 'stage'], 'gig (3)': ['rider', 'payout', 'sessionNotes'], 'the rest': ['song', 'transaction', 'files', 'member', 'request'], quotes: ['quote'] };
for (const [place, kinds] of Object.entries(byPlace))
  test(`@smoke ${place}: one push after the other, each lights its own spot`, async ({ app }) => {
    test.setTimeout(90_000);
    await seedSpots(app);
    const i = await idsOf(app);
    const missed: string[] = [];
    for (const kind of kinds) {
      const row = ROWS.find((r) => r.kind === kind && !r.member)!;
      await tapPush(app, withBand(row.notice(i), i));
      await expectSpot(app, spotOf(app, row), `${kind}: ${row.name}`).catch((e: Error) => missed.push(`${kind}: ${/Received[\s\S]*/.exec(e.message)?.[0].slice(0, 240) ?? e.message.slice(0, 240)}`));
      await app.settle();
    }
    expect(missed, place).toEqual([]);
  });
test.describe('a musician', () => {
  test.use({ role: 'member' });
  test('@smoke their own fee is lit', async ({ app }) => {
    await seedSpots(app);
    const i = await idsOf(app);
    const row = SPOTS.fee[1];
    await tapPush(app, withBand(row.notice(i), i));
    await expectSpot(app, spotOf(app, row), 'their fee');
  });
});

/* From Home: the cards that are about one thing open it as its notification does. */
test('@smoke Home, "Are you in?": the answer buttons are lit, and Back is Home', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    db.event_members.find((m) => m.event_id === wedding.id && m.user_id === me)!.status = 'pending';
    db.notifications = [];
  });
  // By role: in the Duo's Laptop pose the Home under the Band desk is there too, hidden.
  const card = app.page.getByRole('listitem').filter({ hasText: app.t('Are you in?') }).filter({ hasText: SEED.wedding, visible: true }).first();
  await card.getByRole('button').first().click();
  await expectSpot(app, app.page.locator('[data-spotlight]').filter({ visible: true }).first(), 'the answer');
  await app.settle();
  await backTo(app, card, 'Back: Home, on the same card');
});

/* When something is in the way. */
/** Plays in a second band too; the gig is that band's. */
const OTHER = 'e2e00000-0000-4000-8000-0000000b5b00';
const otherBand = async (app: App) => {
  await app.editDb((db, { me }) => {
    db.bands.push({ id: OTHER, name: 'Hudson Horns', created_by: me, created_at: '2026-01-10T12:00:00.000Z' });
    db.band_members.push({ id: 'e2e00000-0000-4000-8000-0000000b5b01', band_id: OTHER, user_id: me, role: 'admin', is_active: true });
    db.events.find((e) => e.title === 'Hudson Valley Wedding')!.band_id = OTHER;
    db.notifications = [];
  });
};
for (const choice of ['Switch to Hudson Horns', 'Just view'])
  test(`another band’s gig, ${choice}: asked first, then the spot is lit`, async ({ app }) => {
    await seedSpots(app);
    const i = await idsOf(app);
    await otherBand(app);
    const row = SPOTS.details[0], n = row.notice(i);
    await tapPush(app, { ...n, data: { ...n.data, band_id: OTHER } });
    await expect(app.page.locator('[data-spotlight]')).toHaveCount(0);
    await app.page.getByRole('button', { name: choice, exact: true }).filter({ visible: true }).click();
    await expectSpot(app, spotOf(app, row), choice);
  });

test('a song playing: its small player never covers the spot', async ({ app }) => {
  test.slow();
  await seedSpots(app);
  const i = await idsOf(app);
  await serveTrack(app);
  await playSong(app);
  for (const kind of ['setlist', 'transaction', 'member'] as const) {
    const row = SPOTS[kind][0];
    await tapPush(app, withBand(row.notice(i), i));
    await expectSpot(app, spotOf(app, row), kind);
    await app.settle();
  }
});

/** The song, playing on its own page (Practice, the reader over it, before 2.0). */
async function playSong(app: App) {
  await openRepertoire(app);
  await openSong(app, SONG);
  await playOnPage(app);
  await expect(transport(app)).toBeVisible();
}

/** The song stops when a notification leaves its page, and says so: over the last row of Money, once (Dec 22). */
test('the message that the music stopped is never over the spot, and Resume is there to tap @smoke', async ({ app }, info) => {
  test.slow();
  await seedSpots(app);
  const i = await idsOf(app);
  await serveTrack(app);
  await playSong(app);
  const row = SPOTS.transaction[0];
  await tapPush(app, withBand(row.notice(i), i));
  const button = app.page.getByRole('button', { name: app.t('Resume'), exact: true });
  const toast = app.page.locator('.bw-toast').filter({ has: button });
  const resume = toast.getByRole('button');
  await expectSpot(app, spotOf(app, row), 'transaction');
  await expect(resume).toBeInViewport({ ratio: 1 });
  // It has stopped moving, and a tap would reach it.
  await resume.click({ trial: true });
  // At rest too, not only at one good moment: the two don't touch.
  const [message, spotBox] = await Promise.all([
    toast.boundingBox(),
    // The row itself: its light may be out by now, the message stays clear of it all the same.
    app.page.locator('[data-spot="transaction"]').filter({ hasText: row.says, visible: true }).first().boundingBox(),
  ]);
  expect(message && spotBox && (message.y + message.height <= spotBox.y || message.y >= spotBox.y + spotBox.height || message.x >= spotBox.x + spotBox.width || message.x + message.width <= spotBox.x), JSON.stringify({ message, spotBox })).toBe(true);
  await caseShot(app, info.project.name, 'spot-under-message');
  // And it does bring the song back. The test ends there, not on Money: on the Duo as a laptop that list
  // crosses the fold (40 px, its rows 8 px apart), so with the lit row in view another row is always on it.
  // The lit row itself is off the fold: expectSpot.
  await resume.click();
  await expect(songPage(app)).toBeVisible({ timeout: 20_000 });
  await expect(pagePlay(app)).toHaveAttribute('data-play', 'playing', { timeout: 20_000 });
  await expect(toast).toHaveCount(0);
});

const todo = SPOTS.todo[0];
const todoSpot = (app: App) => spotOf(app, todo);
const started = async (app: App) => { await seedSpots(app); const i = await idsOf(app); return { i, n: withBand(todo.notice(i), i) }; };

test('a new gig being typed is asked about first; Keep editing lights nothing', async ({ app }) => {
  const { n } = await started(app);
  await openCreate(app, 'New gig');
  const form = app.page.locator('[data-wizard-type="gig"]').filter({ visible: true }).last();
  await form.getByRole('textbox').first().fill('Pier 40 Holiday Party');
  await tapPush(app, n);
  await app.page.getByRole('button', { name: app.t('Keep editing'), exact: true }).filter({ visible: true }).click();
  await app.page.waitForTimeout(1500);
  await expect(app.page.locator('[data-spotlight]')).toHaveCount(0);
  await expect(form.getByRole('textbox').first()).toHaveValue('Pier 40 Holiday Party');
  await tapPush(app, n);
  await app.page.getByRole('button', { name: /^(Discard|Leave)/ }).filter({ visible: true }).click();
  await expectSpot(app, todoSpot(app), 'after Discard');
});

test('Live running asks first; Leave opens the spot', async ({ app }) => {
  const { n } = await started(app);
  await openEvent(app, SEED.gigToday);
  await openLive(app, SEED.gigToday);
  await tapPush(app, n);
  const leave = app.page.getByRole('dialog', { name: app.t('Leave Live?') }).last();
  await expect(leave).toBeVisible();
  await expect(app.page.locator('[data-spotlight]')).toHaveCount(0);
  await leave.getByRole('button', { name: app.t('Leave'), exact: true }).click();
  await expectSpot(app, todoSpot(app), 'after Leave');
});

test('no signal: the gig already read opens, nothing is called gone', async ({ app }) => {
  const { n } = await started(app);
  await tapPush(app, n);
  await expectSpot(app, todoSpot(app), 'with signal');
  await app.settle();
  await systemBack(app);
  // The page is really gone: opened again with no signal, its tasks can't be read. Their section is lit, soon.
  await expect(app.page.locator(`[data-spot-scope="${n.data.event_id}"]`)).toHaveCount(0);
  await app.page.context().setOffline(true);
  await tapPush(app, n);
  await expect(app.page.locator('[data-spot="todo"][data-spotlight]').filter({ visible: true }).first()).toBeVisible({ timeout: 8000 });
  await expect(app.page.getByText(/is no longer there/)).toHaveCount(0);
  await app.page.context().setOffline(false);
});

test('@smoke a to-do deleted meanwhile: one line says so, its section is lit', async ({ app }) => {
  const { n } = await started(app);
  await app.editDb((db) => { db.rehearsal_tasks = db.rehearsal_tasks.filter((t) => t.title !== TODO); });
  await tapPush(app, n);
  await expect(app.page.getByText(/is no longer there/).filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.locator('[data-spotlight]').first()).toBeVisible();
});

/** The invitation left by the seed waits; the fixture no longer closes its pop-up. */
const withInvitation = async (app: App) => {
  await seedSpots(app);
  await app.editDb((db) => { db.notifications = db.seed_notifications; });
  // The app opened on the Calendar: on Home the invitation is on its row, with no pop-up.
  await waitingInvite(app);
  return app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true });
};
/** Not lost: it is offered once the person leaves what the notification opened. */
async function offeredAfterBack(app: App, popup: Locator) {
  await expect(async () => {
    if (!(await popup.isVisible())) await systemBack(app);
    await expect(popup, 'the invitation is offered after Back').toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 12_000 });
  await popup.click();
  await expect(popup).toHaveCount(0);
}

test('@smoke an invitation still to answer never comes over the spot just opened, and is offered after Back', async ({ app }) => {
  const popup = await withInvitation(app);
  const i = await idsOf(app);
  // The app just opened by the push: the invitation may be up already, or come by itself meanwhile.
  await tapPush(app, withBand(SPOTS.transaction[0].notice(i), i));
  await expectSpot(app, spotOf(app, SPOTS.transaction[0]), 'the spot');
  await expect(app.page.locator('[data-spotlight]'), 'lit to the end').toHaveCount(0, { timeout: 5000 });
  await app.page.waitForTimeout(1500);
  await expect(popup, 'no pop-up over what was opened').toHaveCount(0);
  await offeredAfterBack(app, popup);
});

test('@smoke the gig of the push is open: the invitation still waits until Back', async ({ app }) => {
  const popup = await withInvitation(app);
  const i = await idsOf(app);
  await tapPush(app, withBand({ type: 'event_update', data: { event_id: i.rooftop, changes: ['time'] } }, i));
  await expect(eventDetail(app).filter({ hasText: SEED.gigToday }).first()).toBeVisible();
  await app.page.waitForTimeout(2000);
  await expect(popup, 'no pop-up over the gig').toHaveCount(0);
  await offeredAfterBack(app, popup);
});

test('two taps, the first still loading: only the second is lit, and Back works', async ({ app }) => {
  const { i, n } = await started(app);
  await app.page.evaluate(() => {
    const w = window as unknown as { __lit: string[] };
    w.__lit = [];
    new MutationObserver((l) => l.forEach((m) => { const v = (m.target as HTMLElement).dataset.spotlight; if (v) w.__lit.push(v); })).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-spotlight'] });
  });
  await setReadFaults(app, { rehearsal_tasks: 'slow' });
  await tapPush(app, n);
  await tapPush(app, withBand(SPOTS.transaction[0].notice(i), i));
  await expectSpot(app, spotOf(app, SPOTS.transaction[0]), 'the second');
  await app.page.waitForTimeout(2500);
  expect(await app.page.evaluate(() => [...new Set((window as unknown as { __lit: string[] }).__lit)])).toEqual(['transaction']);
});

test('the same notice twice: lit again', async ({ app }) => {
  const { n } = await started(app);
  for (const time of ['first', 'second']) {
    await tapPush(app, n);
    await expectSpot(app, todoSpot(app), time);
    await expect(app.page.locator('[data-spotlight]'), 'the light goes off by itself').toHaveCount(0, { timeout: 5000 });
  }
  await expect(eventDetail(app)).toHaveCount(1);
});

test('types with no spot open their screen and light nothing', async ({ app }) => {
  const i = await idsOf(app);
  for (const n of [
    { type: 'event_reminder', data: { event_id: i.wedding } }, { type: 'event_cancelled', data: { event_id: i.wedding } }, { type: 'event_confirmed', data: { event_id: i.wedding } },
    { type: 'rehearsal_poll', data: { poll_id: 'x' } }, { type: 'song_suggestion', data: { suggestion_id: 'x' } }, { type: 'band_invite', data: {} }, { type: 'song_added', data: {} },
  ])
    expect((pushTarget(n.type, n.data) as { focus?: unknown } | null)?.focus, n.type).toBeUndefined();
  await tapPush(app, withBand({ type: 'event_reminder', data: { event_id: i.wedding } }, i));
  await expect(eventDetail(app)).toBeVisible();
  await app.page.waitForTimeout(1500);
  await expect(app.page.locator('[data-spotlight]')).toHaveCount(0);
});
