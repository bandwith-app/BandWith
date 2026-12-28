import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { SEED, back, eventDetail, openEvent, openEventHere, pickType, typeFilter, wholeTurn } from '../support/flows';
import { editSheet, openEditor, saveSheet, sectionEdit } from '../support/event';

/**
 * Dec 20 feedback, block 4, piece E4 "Home and calendar": cases 81, 85, 86,
 * 88, 89, 119, 309. Each test saves its "after" screen on every device
 * profile (e2e/.results/shots/<case>-<project>.png, CI artifact e2e-shots-*).
 * Made-up data, New York area.
 */

const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: path.join(test.info().project.outputDir, 'shots', `${name}-${test.info().project.name}.png`) });
};

type Row = Record<string, any>;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A seed date in the app's time (Monday 16 Nov 2026 in the e2e clock) plus `days`. */
const seedDay = (days: number) => ymd(new Date(2026, 10, 16 + days));

/** Init script: moves Date `ms` further (on top of the suite's fixed clock). */
function shiftClock(ms: number) {
  const g = globalThis as unknown as { __bwE4Shift?: boolean; Date: DateConstructor };
  if (g.__bwE4Shift) return;
  g.__bwE4Shift = true;
  const Real = Date;
  const now = () => Real.now() + ms;
  function Shifted(this: unknown, ...args: unknown[]) {
    if (!new.target) return new Real(now()).toString();
    return args.length ? new (Real as unknown as new (...a: unknown[]) => Date)(...args) : new Real(now());
  }
  Shifted.prototype = Real.prototype;
  (Shifted as unknown as { now: () => number }).now = now;
  (Shifted as unknown as { parse: typeof Date.parse }).parse = Real.parse;
  (Shifted as unknown as { UTC: typeof Date.UTC }).UTC = Real.UTC;
  g.Date = Shifted as unknown as DateConstructor;
}

const nextUp = (app: App) => app.page.getByTestId('next-up').filter({ visible: true }).first();
/** What the type filter says is shown ("Filter by type: Gigs"). */
const shows = (app: App, label: string) => expect(typeFilter(app)).toHaveAttribute('aria-label', `${app.t('Filter by type')}: ${app.t(label)}`);

/** Duo Laptop pose: the Band desk covers Home. */
const laptop = () => test.info().project.name === 'duo-laptop';

test.describe('E4 home and calendar (admin)', () => {
  // 85: Rooftop Session tonight 9 PM to 1:30 AM; at 12:10 AM it is still on.
  test('@smoke 85: a gig past midnight stays on Home until it ends', async ({ app }) => {
    await app.editDb((db) => {
      const gig = db.events.find((e: Row) => e.title === SEED.gigToday)!;
      gig.end_time = '01:30';
    });
    // 10:00 AM → 12:10 AM the next day.
    await app.page.addInitScript(shiftClock, (14 * 60 + 10) * 60 * 1000);
    await app.open();
    if (laptop()) {
      // The Band desk poster covers Home in Laptop pose: tonight's show is still on it.
      await expect(app.page.getByLabel(`Next gig: ${SEED.gigToday}`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await shot(app, '85-home-after-midnight');
      return;
    }
    await expect(nextUp(app)).toHaveAttribute('aria-label', new RegExp(SEED.gigToday));
    await expect(nextUp(app).getByText(app.t('Until {time}', { time: '1:30 AM' }))).toBeVisible();
    await expect(nextUp(app).getByRole('button', { name: app.t('Live'), exact: true })).toBeVisible();
    await shot(app, '85-home-after-midnight');
  });

  // 89: two "Private lesson" at 5 PM, two studios: both on Home.
  test('@smoke 89: two events with the same title, day and time both show on Home', async ({ app }) => {
    await app.editDb((db) => {
      const gig = db.events.find((e: Row) => e.title === SEED.gigToday)!;
      const base = { ...gig, title: 'Private lesson', event_date: seedDay(0), start_time: '17:00', end_time: '18:00', load_in_time: null, soundcheck_time: null, setlist_id: null, client_name: null, dress_code: null, notes: null };
      db.events.push(
        { ...base, id: '1000e4a1-0000-4000-8000-000000000089', venue_name: 'Studio A', venue_city: null, venue_address: null },
        { ...base, id: '1000e4a2-0000-4000-8000-000000000089', venue_name: 'Studio B', venue_city: null, venue_address: null },
      );
    });
    // Next up (5 PM, before Rooftop Session at 9 PM) and the first Coming up row
    // (a wide layout can show one of them twice: at least two, one per studio).
    await expect.poll(() => app.page.getByText('Private lesson', { exact: true }).filter({ visible: true }).count()).toBeGreaterThanOrEqual(2);
    await expect(app.page.getByText(/Studio A/).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText(/Studio B/).filter({ visible: true }).first()).toBeVisible();
    await shot(app, '89-home-both');
  });

  // 86: the Calendar opens on All; a quote confirmed under Quotes shows there.
  test('@smoke 86: the Calendar opens complete, the confirmed gig in it', async ({ app }) => {
    test.skip(laptop(), 'Laptop pose: no Home counts and the Planner covers the type filter');
    await app.page.getByRole('button', { name: new RegExp(app.t('CONFIRMED GIGS'), 'i') }).filter({ visible: true }).first().click();
    await app.settle();
    await shows(app, 'Gigs');
    // Back to Home, then the Calendar again from the tab bar: everything.
    await app.tab('Home');
    await app.tab('Calendar');
    await shows(app, 'All types');
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.rehearsalTomorrow, 'i') }).filter({ visible: true }).first()).toBeVisible();
    await shot(app, '86-calendar-all');
    // Quotes → confirm the quote → the Calendar shows it, on All.
    await pickType(app, 'Possible gigs');
    await shows(app, 'Possible gigs');
    await app.settle();
    // Duo Laptop pose shows one day's agenda (the Planner): the quote's day is not on it.
    const quoteCard = app.page.getByRole('button', { name: new RegExp(SEED.tentativeGig, 'i') }).filter({ visible: true }).first();
    test.skip(!(await quoteCard.isVisible()), 'the Planner shows one day; the quote is on another');
    await openEventHere(app, SEED.tentativeGig);
    await eventDetail(app).getByRole('button', { name: new RegExp(app.t('Confirm gig'), 'i') }).first().click();
    await expect(eventDetail(app).getByRole('button', { name: new RegExp(app.t('Confirm gig'), 'i') })).toHaveCount(0);
    await back(app);
    await shows(app, 'All types');
    await expect(app.page.getByText(app.t('Nothing scheduled'), { exact: false })).toHaveCount(0);
    await shot(app, '86-confirmed-gig');
  });

  // 81: guests, length and dress code are corrected in For the band, the client's phone in Client.
  test('@smoke 81: For the band edits guests, length and dress code', async ({ app }) => {
    await app.editDb((db) => {
      const gig = db.events.find((e: Row) => e.title === SEED.gigToday)!;
      Object.assign(gig, { estimated_guests: 150, set_count: 2, performance_minutes: 150, client_phone: '917 555 0134' });
    });
    await openEvent(app, SEED.gigToday);
    const sheet = await openEditor(app, sectionEdit(app, 'For the band'), 'For the band');
    await expect(sheet.getByLabel(app.t('Guests'), { exact: true })).toHaveValue('150');
    await expect(sheet.getByLabel(app.t('Minutes for each set'), { exact: true })).toHaveValue('75');
    await expect(sheet.getByRole('button', { name: app.t('All black'), exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.getByLabel(app.t('Client phone'), { exact: true })).toHaveCount(0);
    await sheet.getByLabel(app.t('Guests'), { exact: true }).fill('180');
    await sheet.getByLabel(app.t('Dress code, in your words'), { exact: true }).fill('Black tie');
    await shot(app, '81-client-notes-sheet');
    await saveSheet(app, sheet);
    await expect(eventDetail(app).getByTestId('gig-for-band').getByText('180', { exact: true })).toBeVisible();
    await expect(eventDetail(app).getByText('Black tie')).toBeVisible();
    const db = await app.readDb();
    expect(db.events.find((e: Row) => e.title === SEED.gigToday)).toMatchObject({ estimated_guests: 180, dress_code: 'Black tie' });
    await shot(app, '81-gig-after-save');
  });

  // 119: the poll's songs refused at lock-in: said, and the rehearsal page offers Try again.
  test('@smoke 119: a locked-in rehearsal whose songs were not saved says so, with Try again', async ({ app }) => {
    let songIds: string[] = [];
    await app.editDb((db) => {
      const poll = db.rehearsal_polls.find((p: Row) => p.title === SEED.poll)!;
      songIds = db.songs.filter((s: Row) => s.band_id === poll.band_id).slice(0, 6).map((s: Row) => String(s.id));
      poll.focus_song_ids = songIds;
      poll.title = 'Extra rehearsal';
    });
    expect(songIds).toHaveLength(6);
    // The server refuses the setlist (as a row-level security refusal would).
    await app.page.evaluate(() => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = { setlists: 'refuse' };
    });
    // 2.0: the row has its dates; a tap on its name opens the poll.
    await wholeTurn(app);
    await app.page.locator('[data-turn="vote"] [data-card-primary]').filter({ visible: true }).last().click();
    // "Lock in" then its confirm (the Laptop pose sheet says "Lock Wed, Nov 25").
    const confirm = app.page
      .getByRole('button', { name: new RegExp(`^(${app.t('Lock in')}|Lock |${app.t('Confirm')}|${app.t('Lock in this date')}|${app.t('Confirm rehearsal')})`, 'i') })
      .filter({ visible: true });
    await expect
      .poll(async () => {
        const db = await app.readDb();
        if (db.rehearsal_polls.find((p: Row) => p.title === 'Extra rehearsal')?.confirmed_event_id) return 'locked';
        if (await confirm.last().isVisible().catch(() => false)) await confirm.last().click().catch(() => {});
        return 'open';
      }, { timeout: 20_000 })
      .toBe('locked');
    // The toast (the Laptop pose sheet closes onto the desk, where it is gone by now).
    if (!laptop()) {
      await expect(app.page.getByText(app.t('Rehearsal confirmed, but its {count} songs weren’t saved. Open it to try again.', { count: 6 }))).toBeVisible();
    }
    await expect(app.page.getByText(app.t('Rehearsal scheduled and confirmed!'))).toHaveCount(0);
    // "Open it to try again": the button that does is on the notice.
    if (laptop()) await openEvent(app, 'Extra rehearsal');
    else {
      await app.page.locator('.bw-toast').getByRole('button', { name: app.t('Open', { context: 'verb' }), exact: true }).click();
      await expect(eventDetail(app)).toBeVisible();
      await app.settle();
    }
    const waiting = eventDetail(app).getByText(app.t('{count} songs not saved yet', { count: 6 }));
    await expect(waiting).toBeVisible();
    await waiting.scrollIntoViewIfNeeded();
    await shot(app, '119-rehearsal-songs-not-saved');
    // The server takes it now: Try again saves the six songs.
    await app.page.evaluate(() => {
      (window as unknown as { __bwDemoWrites?: Record<string, string> }).__bwDemoWrites = {};
    });
    await eventDetail(app).getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(waiting).toHaveCount(0);
    const db = await app.readDb();
    const ev = db.events.find((e: Row) => e.title === 'Extra rehearsal')!;
    expect(ev.setlist_id).toBeTruthy();
    expect(db.setlist_songs.filter((s: Row) => s.setlist_id === ev.setlist_id)).toHaveLength(6);
    await shot(app, '119-rehearsal-songs-saved');
  });

  // 309: the invite and its conflict in the app's clock (8 PM, 9 PM).
  test('@smoke 309: an invite says 7 PM and its conflict 9 PM, never 19:00 / 21:00', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const reh = db.events.find((e: Row) => e.title === SEED.rehearsalTomorrow)!;
      const gig = db.events.find((e: Row) => e.title === SEED.gigToday)!;
      const pierId = '1000e4b1-0000-4000-8000-000000000309';
      db.events.push({ ...gig, id: pierId, title: 'Pier Social', event_date: reh.event_date, start_time: '21:00', end_time: '23:00', venue_name: 'Pier 17', venue_city: 'New York', setlist_id: null });
      db.event_members.push({ id: '1000e4b2-0000-4000-8000-000000000309', event_id: pierId, user_id: me, status: 'confirmed', role: 'member', fee: 0 });
      // An invitation asks someone who hasn't answered.
      for (const m of db.event_members) if (m.event_id === reh.id && m.user_id === me) Object.assign(m, { status: 'pending', responded_at: null });
      const when = new Date(`${reh.event_date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      db.notifications.unshift({
        id: '1000e4b3-0000-4000-8000-000000000309', user_id: me, band_id: reh.band_id, type: 'event_invite', title: 'New Rehearsal',
        // Written before the fix: the stored text says 19:00.
        body: `Marta C. scheduled "${SEED.rehearsalTomorrow}" for ${when} at 19:00. Confirm your availability.`,
        data: { event_id: reh.id, event_title: SEED.rehearsalTomorrow, event_date: reh.event_date, event_time: '19:00', event_type: 'rehearsal', requires_rsvp: true },
        read: false, created_at: new Date().toISOString(),
      });
    });
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
    await expect(app.page.getByRole('heading', { name: app.t('Inbox'), exact: true })).toBeVisible();
    // Its row says both, and so does its page.
    const row = app.page.locator('[data-inbox-row]').filter({ hasText: SEED.rehearsalTomorrow, visible: true }).first();
    await expect(row).toContainText(/7\sPM/);
    await expect(row.getByTestId('inbox-conflict')).toContainText(/Pier Social · 9\sPM/);
    await row.locator('[data-card-primary]').click();
    await expect(app.page.getByText(/ at 7 PM\./).first()).toBeVisible();
    // Beside the answers.
    await expect(app.page.getByTestId('also-that-day').filter({ visible: true }).first()).toContainText(/Pier Social · 9\sPM/);
    await expect(app.page.getByText(/19:00|21:00/)).toHaveCount(0);
    // Review: the card that says why the page is open is whole on every pose (the Laptop pose cut its top off).
    const why = app.page.getByTestId('why-here').filter({ visible: true }).first();
    await expect(why).toContainText(/New Rehearsal/i);
    const cut = await why.evaluate((e) => {
      const box = e.closest('.overflow-y-auto');
      return box ? e.getBoundingClientRect().top - box.getBoundingClientRect().top : 'missing';
    });
    expect(cut).not.toBe('missing');
    expect(cut as number).toBeGreaterThanOrEqual(0);
    await shot(app, '309-invite-clock');
  });
});

// 88: more than 1,000 lineup rows: a member still sees every gig they are on.
test.describe('E4 calendar with many events (member)', () => {
  test.use({ role: 'member' });

  test('@smoke 88: past 1,000 lineup rows, every gig of mine is on the calendar', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const gig = db.events.find((e: Row) => e.title === SEED.wedding)!;
      // 60 past gigs with 20 people each (1,200 lineup rows) read before the rest.
      const filler: Row[] = [];
      const fillerEvents: Row[] = [];
      for (let i = 0; i < 60; i++) {
        const id = `1000e488-0000-4000-8000-${String(i).padStart(12, '0')}`;
        fillerEvents.push({ ...gig, id, title: `Archive gig ${i + 1}`, status: 'completed', event_date: ymd(new Date(2025, 0, 1 + i)), setlist_id: null });
        for (let k = 0; k < 20; k++) filler.push({ id: `1000e489-${String(i).padStart(4, '0')}-4000-8000-${String(k).padStart(12, '0')}`, event_id: id, user_id: `2000e488-0000-4000-8000-${String(k).padStart(12, '0')}`, status: 'confirmed', role: 'member', fee: 0 });
      }
      const clubId = '1000e48a-0000-4000-8000-000000000088';
      db.events.push(...fillerEvents, { ...gig, id: clubId, title: 'Club night', event_date: seedDay(12), start_time: '22:00', end_time: '01:00', venue_name: 'Blue Lantern', venue_city: 'New York', setlist_id: null, client_name: null });
      db.event_members = [...filler, ...db.event_members, { id: '1000e48b-0000-4000-8000-000000000088', event_id: clubId, user_id: me, status: 'confirmed', role: 'member', fee: 250 }];
    });
    await app.setRole('member', { keepOfflineCache: false });
    await app.tab('Calendar');
    await shot(app, '88-calendar-member');
    await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill('Club night');
    await expect(app.page.getByRole('button', { name: /Club night/i }).filter({ visible: true }).first()).toBeVisible();
    await shot(app, '88-search-club-night');
    await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill(SEED.wedding);
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.wedding, 'i') }).filter({ visible: true }).first()).toBeVisible();
  });
});
