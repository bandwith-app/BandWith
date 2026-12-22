/**
 * "Not needed for this gig" (owner, Dec 22, migration 307): a band that uses no
 * riders or contracts says so once, and Show readiness, the gig page and Home
 * stop asking. Nothing that exists is ever hidden.
 */
import { test, expect, type App } from '../fixtures';
import { eventDetail, openCreate, openEvent, pickGigDate, toGigCheckStep } from '../support/flows';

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
const ready = (app: App) => eventDetail(app).locator(READY);
const row = (app: App, key: string) => ready(app).locator(`[data-readiness="${key}"]`);

test('Skip stays in place with Undo; opened again it is under the closed line, and Home counts the same', async ({ app }) => {
  await barGig(app);
  await openEvent(app, TITLE);
  await expect(ready(app).getByRole('heading')).toContainText('3/5');
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'to-do');
  await expect(row(app, 'rider')).toContainText('To do');

  await row(app, 'rider').getByRole('button', { name: /^Skip: Rider & stage/ }).click();
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'not-needed');
  await expect(row(app, 'rider')).toContainText('Not needed for this gig');
  await expect(row(app, 'rider')).toContainText('We won’t ask for it or count it.');
  await expect(ready(app).getByRole('heading')).toContainText('3/4 · 1 not needed');
  // The same place in the list: right after the lyrics.
  expect(await ready(app).locator('[data-readiness]').evaluateAll((els) => els.map((e) => e.getAttribute('data-readiness')))).toEqual(['setlist', 'lyrics', 'rider', 'contract', 'lineup']);
  await expect.poll(() => saved(app)).toEqual(['rider']);
  // Its section folds to one quiet line, and the bottom button stops naming it.
  await expect(eventDetail(app).getByTestId('rider-folded')).toBeAttached();
  await expect(eventDetail(app).getByRole('button', { name: /^Complete/ })).not.toContainText(/rider/i);

  await row(app, 'rider').getByRole('button', { name: 'Undo: Rider & stage' }).click();
  await app.check('two checks after an undo');
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'to-do');
  await expect.poll(() => saved(app)).toEqual([]);

  // Both, one right after the other.
  await row(app, 'rider').getByRole('button', { name: /^Skip/ }).click();
  await row(app, 'contract').getByRole('button', { name: /^Skip/ }).click();
  await expect(ready(app).getByRole('heading')).toContainText('3/3 · 2 not needed');
  await expect.poll(() => saved(app)).toEqual(['rider', 'contract']);
  await expect(eventDetail(app).getByRole('button', { name: /^Complete/ })).toHaveCount(0);

  await app.page.reload();
  await openEvent(app, TITLE);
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

test('a rider that exists is never hidden, and members read the same words without the actions', async ({ app }) => {
  await barGig(app, { not_needed: ['rider', 'contract'] });
  await app.editDb((db) => {
    const r = db.contracts.find((c) => c.type === 'rider')!;
    const e = db.events.find((x) => x.title === 'Friday at Harbor Bar')!;
    db.contracts.push({ ...r, id: '10000999-0000-4000-8000-000000000999', event_id: e.id, title: 'Rider, Harbor Bar', version: 1, status: 'draft', sent_at: null, viewed_at: null, event_name: e.title });
  });
  await openEvent(app, TITLE);
  await expect(row(app, 'rider')).toHaveAttribute('data-state', 'to-do');
  await expect(row(app, 'rider').getByRole('button', { name: /^Skip/ })).toHaveCount(0);
  await expect(ready(app).getByRole('heading')).toContainText('3/4 · 1 not needed');
  await expect(eventDetail(app).getByTestId('rider-folded')).toHaveCount(0);

  await app.editDb((db) => { db.contracts = db.contracts.filter((c) => c.id !== '10000999-0000-4000-8000-000000000999'); });
  await app.setRole('member');
  await openEvent(app, TITLE);
  await expect(ready(app).getByRole('heading')).toContainText('3/3 · 1 not needed');
  await ready(app).getByRole('button', { name: 'Not needed for this gig · 1' }).click();
  await expect(row(app, 'rider')).toContainText('Rider & stage');
  await expect(ready(app).getByRole('button', { name: /Bring back|Skip|Undo/ })).toHaveCount(0);
});

test('New gig: what is turned off is said before Create, saved with the gig, and kept for the next one', async ({ app }) => {
  await app.open();
  const chip = (name: string) => app.page.getByTestId('gig-needs').filter({ visible: true }).first().getByRole('button', { name, exact: true });
  await openCreate(app, 'New gig');
  await expect(chip('Rider & stage')).toHaveAttribute('aria-pressed', 'true');
  await chip('Rider & stage').click();
  await chip('Contract').click();
  await app.check('what this gig needs');
  await pickGigDate(app);
  await toGigCheckStep(app);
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
  await expect(ready(app).getByRole('heading')).toContainText('2 not needed');
  await app.check('new gig with two checks left out');

  await app.page.reload();
  await openCreate(app, 'New gig');
  await expect(chip('Rider & stage')).toHaveAttribute('aria-pressed', 'false');
  await expect(chip('Contract')).toHaveAttribute('aria-pressed', 'false');
});
