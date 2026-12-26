/**
 * "Not needed for this gig" (owner, Dec 22, migration 307): a band that uses no
 * riders or contracts says so once, and Show readiness, the gig page and Home
 * stop asking. Nothing that exists is ever hidden.
 */
import { test, expect, type App } from '../fixtures';
import { eventDetail, openCreate, openEvent, openResidency, openRow, pickGigDate } from '../support/flows';
import { openReadiness } from '../support/event';

const TITLE = 'Friday at Harbor Bar';
const READY = 'section[aria-label="Show readiness"]';
const GONE = /Rooftop Session|Weekly rehearsal|Vocal lesson|Jazz Club Night/;

test.use({ autoOpen: false });

/** One bar gig, next up: setlist, lyrics and lineup done; no rider, no contract. */
async function barGig(app: App, extra: Record<string, unknown> = {}): Promise<void> {
  await app.open();
  await app.editDb((db) => {
    const gone = db.events.filter((e) => GONE.test(String(e.title))).map((e) => e.id);
    db.events = db.events.filter((e) => !gone.includes(e.id));
    const e = db.events.find((x) => x.title === 'Tech Summit Afterparty')!;
    Object.assign(e, { title: TITLE, event_date: '2026-11-20', date: '2026-11-20', venue_name: 'Harbor Bar', venue_address: '40 Water St', venue_city: 'Brooklyn', fee: 900, setlist_id: db.setlists[0].id, ...extra });
    db.notifications = (db.notifications || []).filter((n) => !gone.includes(n.reference_id));
    db.event_members = db.event_members.filter((m) => !gone.includes(m.event_id));
    for (const m of db.event_members) if (m.event_id === e.id) m.status = 'confirmed';
    const songs = db.setlist_songs.filter((s) => s.setlist_id === e.setlist_id).map((s) => s.song_id);
    for (const s of db.songs) if (songs.includes(s.id) && !s.lyrics) s.lyrics = '[C]One more [G]night';
  });
}
const saved = async (app: App) => (await app.readDb()).events.find((e) => e.title === TITLE)!.not_needed ?? null;
/** 2.0: on phones the list opens from the page's own button; its count is written over it on tablets only. */
async function expectCount(app: App, done: number, total: number, skipped = 0): Promise<void> {
  await openReadiness(app);
  const heading = ready(app).getByRole('heading');
  if (await heading.count()) await expect(heading).toContainText(`${done}/${total}${skipped ? ` · ${skipped} not needed` : ''}`);
  await expect(ready(app).locator('[data-readiness][data-state="done"]')).toHaveCount(done);
  await expect(ready(app).locator('[data-readiness][data-state="to-do"]')).toHaveCount(total - done);
}
/** The page's button for what is open: "See what's open" on phones, "Complete: ..." on tablets. */
const next = (app: App) => eventDetail(app).getByRole('button', { name: /^(See what’s open|Complete)/ });
const ready = (app: App) => eventDetail(app).locator(READY);
const row = (app: App, key: string) => ready(app).locator(`[data-readiness="${key}"]`);

test('Skip stays in place with Undo; opened again it is under the closed line, and Home counts the same @smoke', async ({ app }) => {
  await barGig(app);
  await openEvent(app, TITLE);
  await expectCount(app, 3, 5);
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'to-do');
  await expect(row(app, 'rider')).toContainText('To do');

  await row(app, 'rider').getByRole('button', { name: /^Skip: Rider & stage/ }).click();
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'not-needed');
  await expect(row(app, 'rider')).toContainText('Not needed for this gig');
  await expect(row(app, 'rider')).toContainText('We won’t ask for it or count it.');
  await expectCount(app, 3, 4, 1);
  // The same place in the list: right after the lyrics.
  expect(await ready(app).locator('[data-readiness]').evaluateAll((els) => els.map((e) => e.getAttribute('data-readiness')))).toEqual(['setlist', 'lyrics', 'rider', 'contract', 'lineup']);
  await expect.poll(() => saved(app)).toEqual(['rider']);
  // Its section folds to one quiet line, and the bottom button stops naming it.
  await expect(eventDetail(app).getByTestId('rider-folded')).toBeAttached();
  await expect(next(app)).not.toContainText(/rider/i);

  await row(app, 'rider').getByRole('button', { name: 'Undo: Rider & stage' }).click();
  await app.check('two checks after an undo');
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'to-do');
  await expect.poll(() => saved(app)).toEqual([]);

  // Both, one right after the other.
  await row(app, 'rider').getByRole('button', { name: /^Skip/ }).click();
  await row(app, 'contract').getByRole('button', { name: /^Skip/ }).click();
  await expectCount(app, 3, 3, 2);
  await expect.poll(() => saved(app)).toEqual(['rider', 'contract']);
  await expect(next(app)).toHaveCount(0);

  await app.page.reload();
  await openEvent(app, TITLE);
  await openReadiness(app);
  await expect(row(app, 'rider')).toHaveCount(0);
  await ready(app).getByRole('button', { name: 'Not needed for this gig · 2' }).click();
  await row(app, 'contract').getByRole('button', { name: 'Bring back: Contract' }).click();
  await expect(row(app, 'contract')).toHaveAttribute('data-state', 'to-do');
  await expect.poll(() => saved(app)).toEqual(['rider']);
});

test('Home says the same number, and nothing about what is not needed', async ({ app }) => {
  await barGig(app, { not_needed: ['rider', 'contract'] });
  await app.page.reload();
  await app.tab('Home');
  const card = app.page.getByTestId('next-up').filter({ visible: true }).first();
  await expect(card).toContainText(TITLE, { ignoreCase: true });
  await expect(card).not.toContainText(/No (rider|contract) yet/);
});

test('a rider that exists is never hidden, and members have no list of what only an admin can do', async ({ app }) => {
  await barGig(app, { not_needed: ['rider', 'contract'] });
  await app.editDb((db) => {
    const r = db.contracts.find((c) => c.type === 'rider')!;
    const e = db.events.find((x) => x.title === 'Friday at Harbor Bar')!;
    db.contracts.push({ ...r, id: '10000999-0000-4000-8000-000000000999', event_id: e.id, title: 'Rider, Harbor Bar', version: 1, status: 'draft', sent_at: null, viewed_at: null, event_name: e.title });
  });
  await openEvent(app, TITLE);
  await openReadiness(app);
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'to-do');
  await expect(row(app, 'rider').getByRole('button', { name: /^Skip/ })).toHaveCount(0);
  await expectCount(app, 3, 4, 1);
  await expect(eventDetail(app).getByTestId('rider-folded')).toHaveCount(0);

  await app.editDb((db) => { db.contracts = db.contracts.filter((c) => c.id !== '10000999-0000-4000-8000-000000000999'); });
  await app.setRole('member');
  await openEvent(app, TITLE);
  // 2.0: only an admin can do any of it, so a member has no list of it.
  await expect(eventDetail(app).getByRole('heading', { name: new RegExp(TITLE, 'i') }).first()).toBeVisible();
  await app.settle();
  await expect(ready(app)).toHaveCount(0);
});

test('New gig: what is turned off is said before Create, saved with the gig, and kept for the next one @smoke', async ({ app }) => {
  await app.open();
  const chip = (name: string) => app.page.getByTestId('gig-needs').filter({ visible: true }).first().getByRole('button', { name, exact: true });
  await openCreate(app, 'New gig');
  await openRow(app, 'What this gig needs');
  await expect(chip('Rider & stage')).toHaveAttribute('aria-pressed', 'true');
  await chip('Rider & stage').click();
  await chip('Contract').click();
  await app.check('what this gig needs');
  await pickGigDate(app);
  const line = app.page.getByTestId('gig-left-out').filter({ visible: true }).first();
  await line.scrollIntoViewIfNeeded();
  await expect(line).toHaveText('Not needed: Rider & stage, Contract');
  const before = (await app.readDb()).events.map((e) => e.id);
  await app.page.getByRole('button', { name: /^Create gig/i }).filter({ visible: true }).last().click();
  await expect(app.page.getByText('Gig created', { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await app.readDb()).events.filter((e) => !before.includes(e.id)).map((e) => e.not_needed))
    .toEqual([['rider', 'contract']]);
  await app.page.getByRole('button', { name: app.t('OPEN'), exact: true }).filter({ visible: true }).last().click();
  await openReadiness(app);
  await expect(ready(app).getByRole('button', { name: 'Not needed for this gig · 2' })).toBeVisible();
  await app.check('new gig with two checks left out');

  await app.page.reload();
  await openCreate(app, 'New gig');
  // Kept, and said on the closed row; open, the same two are off.
  await expect(app.page.getByTestId('gig-left-out').filter({ visible: true }).first()).toHaveText('Not needed: Rider & stage, Contract');
  await openRow(app, 'What this gig needs');
  await expect(chip('Rider & stage')).toHaveAttribute('aria-pressed', 'false');
  await expect(chip('Contract')).toHaveAttribute('aria-pressed', 'false');
});

/** Four Fridays at the Blue Note still to come (the tests' today is Nov 16), and one already played. */
async function residency(app: App): Promise<string[]> {
  await app.open();
  await app.editDb((db, { me }) => {
    const FRIDAYS = ['2026-11-20', '2026-11-27', '2026-12-04', '2026-12-11', '2026-11-13'];
    const band = db.band_members.find((m) => m.user_id === me && m.role === 'admin')!.band_id as string;
    const now = new Date().toISOString();
    const sid = 'e2e00000-0000-4000-8000-0000000a0307';
    db.gig_series = db.gig_series ?? [];
    db.gig_series_members = db.gig_series_members ?? [];
    db.gig_series.push({ id: sid, band_id: band, title: 'Blue Note', venue_name: 'Blue Note', venue_address: '131 W 3rd St', venue_city: 'New York', weekdays: [5], start_time: '21:00', end_time: '23:30', start_date: '2026-11-13', end_date: '2026-12-11', night_fee: 800, currency: 'USD', notes: null, status: 'active', created_by: me, created_at: now, updated_at: now });
    db.gig_series_members.push({ series_id: sid, user_id: me, role: null, fee: 200, created_at: now });
    FRIDAYS.forEach((day, i) => {
      const id = `e2e00000-0000-4000-8000-0000000b307${i}`;
      db.events.push({ id, band_id: band, title: 'Blue Note', event_type: 'gig', status: 'confirmed', event_date: day, date: day, start_time: '21:00', end_time: '23:30', venue: 'Blue Note', venue_name: 'Blue Note', venue_address: '131 W 3rd St', venue_city: 'New York', fee: 800, price: 0, currency: 'USD', notes: null, series_id: sid, created_by: me, created_at: now, updated_at: now, payment_status: 'pending', not_needed: i === 2 ? ['contract'] : null });
      db.event_members.push({ id: `e2e00000-0000-4000-8000-0000000c307${i}`, created_at: now, event_id: id, user_id: me, role: null, fee: 200, status: 'confirmed', responded_at: now });
    });
  });
  return [0, 1, 2, 3, 4].map((i) => `e2e00000-0000-4000-8000-0000000b307${i}`);
}

/** Its next night, Nov 20: from the residency's own page, or from the Planner, which has no residency card. */
async function openNextNight(app: App, profile: string): Promise<void> {
  await app.tab('Calendar');
  await app.settle();
  if (profile === 'duo-laptop') {
    await openEvent(app, 'Blue Note');
  } else {
    const card = app.page.getByTestId('series-card').filter({ visible: true, hasText: 'Blue Note' });
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await app.page.getByTestId('residency-screen').getByTestId('residency-night').filter({ hasText: 'Nov 20' }).getByRole('button').first().click();
  }
  await app.settle();
  await expect(eventDetail(app).getByRole('img', { name: /Nov 20/i }).first()).toBeAttached();
  await openReadiness(app);
}

test('a residency: Skip asks this night or all upcoming nights, and Undo takes back the same ones @smoke', async ({ app }, info) => {
  const ids = await residency(app);
  const nights = async () => {
    const db = await app.readDb();
    return ids.map((id) => [...((db.events.find((e) => e.id === id)!.not_needed as string[] | null) ?? [])].sort().join());
  };
  await openNextNight(app, info.project.name);
  await row(app, 'rider').getByRole('button', { name: /^Skip/ }).click();
  await app.check('which nights');
  const sheet = app.page.getByRole('dialog', { name: 'Skip: Rider & stage' });
  await sheet.getByRole('button', { name: /^All upcoming nights/ }).click();
  await expect(row(app, 'rider')).toContainText('Not needed on all upcoming nights');
  // The night already played stays as it is.
  await expect.poll(nights).toEqual(['rider', 'rider', 'contract,rider', 'rider', '']);
  await row(app, 'rider').getByRole('button', { name: /^Undo/ }).click();
  await expect.poll(nights).toEqual(['', '', 'contract', '', '']);

  await row(app, 'contract').getByRole('button', { name: /^Skip/ }).click();
  await app.page.getByRole('dialog', { name: 'Skip: Contract' }).getByRole('button', { name: 'This night', exact: true }).click();
  await expect(row(app, 'contract')).toContainText('Not needed for this gig');
  await expect.poll(nights).toEqual(['contract', '', 'contract', '', '']);
});

test('a new residency asks what its nights need, and saves it on every one', async ({ app }) => {
  await app.open();
  await openCreate(app, 'New gig');
  await openResidency(app);
  const layer = app.page.getByTestId('residency-layer');
  await layer.locator('#residency-venue').fill('Blue Note');
  // The venue search suggests places: pick one, as a user would.
  await app.page.getByRole('option', { name: /Blue Note Studios/i }).or(app.page.getByRole('button', { name: /Blue Note Studios/i })).first().click();
  await app.settle();
  await layer.getByRole('group', { name: app.t('Days of the week') }).getByRole('button').nth(4).click(); // Fri
  await layer.getByRole('radio', { name: app.t('A number of nights') }).click();
  await layer.getByPlaceholder(app.t('e.g. 12')).fill('3');
  const chip = layer.getByTestId('gig-needs').getByRole('button', { name: 'Rider & stage', exact: true });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await app.check('a residency and what it needs');
  await expect(layer.getByTestId('gig-left-out')).toHaveText('Not needed: Rider & stage');
  const before = (await app.readDb()).events.map((e) => e.id);
  await layer.getByRole('button', { name: 'Create 3 nights' }).click();
  await expect.poll(async () => (await app.readDb()).events.filter((e) => !before.includes(e.id)).map((e) => e.not_needed)).toEqual([['rider'], ['rider'], ['rider']]);
});

test('a stage plot made for this gig stays on the page after Skip', async ({ app }) => {
  await barGig(app);
  await app.editDb((db) => {
    const e = db.events.find((x) => x.title === 'Friday at Harbor Bar')!;
    const made = db.event_stage[0];
    db.event_stage = db.event_stage.filter((s) => s.event_id !== e.id);
    // Its first save: the count of changes is still 0.
    db.event_stage.push({ ...made, event_id: e.id, band_id: e.band_id, revision: 0, created_at: '2026-11-05T18:00:00+00:00', updated_at: '2026-11-05T18:00:00+00:00' });
  });
  await app.page.reload();
  await openEvent(app, TITLE);
  await openReadiness(app);
  await row(app, 'rider').getByRole('button', { name: /^Skip/ }).click();
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'not-needed');
  await expect(eventDetail(app).getByTestId('rider-folded')).toHaveCount(0);
  await expect(eventDetail(app).getByText('RIDER & STAGE').first()).toBeAttached();
});
