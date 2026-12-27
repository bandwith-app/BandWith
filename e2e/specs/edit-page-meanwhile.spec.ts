import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, eventOption, SEED } from '../support/flows';
import { sectionEdit } from '../support/event';
import { setWriteFaults } from '../support/b2';

/**
 * The full Edit page saves what was changed in it, over what it opened with
 * (follow-up of 12-20 #118): another admin adds or takes off a musician, or
 * changes a fee, while the form is open. The form wrote its whole lineup and
 * every fee: who was added meanwhile was removed (and told so), who was taken
 * off came back, and the newer fees were lost without a word.
 */
const TECH = '1000025d-0000-4000-8000-000000000605';
const MARTA = '10000002-0000-4000-8000-000000000002';
const SAM = '10000005-0000-4000-8000-000000000005';
const SETLIST = '10000999-0000-4000-8000-000000000999';
type Row = Record<string, unknown>;
type LiveDb = { __bwDemoDb: () => Record<string, Row[]>; __bwDemoNotifications?: unknown[] };

/** The gig at $1,500, everyone at $250. Its setlist has a row with no song, so its EDIT opens the full Edit page. */
async function gigAt1500(app: App, samOff = false) {
  await app.editDb((db) => {
    const e = db.events.find((x) => x.id === TECH)!;
    e.fee = 1500;
    e.setlist_id = SETLIST;
    db.setlists.push({ id: SETLIST, band_id: db.bands[0].id, name: 'Afterparty set', description: null, is_template: false, song_count: 1, total_duration_seconds: 0, created_by: e.created_by, created_at: e.created_at, updated_at: e.created_at });
    db.setlist_songs.push({ id: '10000998-0000-4000-8000-000000000998', setlist_id: SETLIST, song_id: null, position: 1, set_number: 1, notes: null, created_at: e.created_at });
    for (const m of db.event_members) if (m.event_id === TECH) m.fee = 250;
    if (samOff) db.event_members = db.event_members.filter((m) => !(m.event_id === TECH && m.user_id === SAM));
  });
}

async function openEditPage(app: App) {
  await openEvent(app, SEED.corporateGig);
  const tab = eventDetail(app).getByRole('tab', { name: new RegExp(`^${app.t('Setlist')}$`, 'i') });
  await expect(eventDetail(app).getByRole('tablist').or(sectionEdit(app, 'SETLIST')).first()).toBeVisible();
  if (await tab.count()) await tab.click();
  await sectionEdit(app, 'SETLIST').click();
  await expect(app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last()).toBeVisible();
  await app.settle();
}

async function typeMartasFee(app: App, fee: string) {
  const field = app.page.getByLabel(app.t('Fee for {name}', { name: 'Marta C.' })).filter({ visible: true }).last();
  if (!(await field.count())) await app.page.getByRole('button', { name: new RegExp(app.t('Band & compensation'), 'i') }).filter({ visible: true }).last().click();
  await field.fill(fee);
}

async function save(app: App) {
  await app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last().click();
  await expect(app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true })).toHaveCount(0);
}

const feesKept = /Someone else changed the fees of .* meanwhile, so yours weren’t saved\. They’re kept in /;
/** The changes kept in "Not saved" on this device. */
const notSaved = (app: App) => app.page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('bw:live_refused:')).map(([, v]) => v).join(''));

/** Another admin, meanwhile: the demo's own data, without a reload. */
const meanwhile = (app: App, change: { add?: string; off?: string; gigFee?: number; martaFee?: number; status?: string; song?: boolean }) =>
  app.page.evaluate(
    ({ gig, marta, setlist, c }) => {
      const db = (globalThis as unknown as LiveDb).__bwDemoDb();
      if (c.add) db.event_members.push({ ...db.event_members.find((m) => m.event_id === gig)!, id: '10000997-0000-4000-8000-000000000997', user_id: c.add, status: 'confirmed', fee: 300 });
      if (c.off) db.event_members.splice(db.event_members.findIndex((m) => m.event_id === gig && m.user_id === c.off), 1);
      if (c.song) db.setlist_songs.push({ ...db.setlist_songs.find((s) => s.setlist_id === setlist && s.song_id)!, id: '10000995-0000-4000-8000-000000000995', song_id: db.songs[1].id, position: 3 });
      if (c.status) db.events.find((e) => e.id === gig)!.status = c.status;
      if (c.gigFee !== undefined) db.events.find((e) => e.id === gig)!.fee = c.gigFee;
      if (c.martaFee !== undefined) db.event_members.find((m) => m.event_id === gig && m.user_id === marta)!.fee = c.martaFee;
    },
    { gig: TECH, marta: MARTA, setlist: SETLIST, c: change },
  );

/** The gig as the database has it now, and who was told they are off it. */
const now = (app: App) =>
  app.page.evaluate((gig) => {
    const g = globalThis as unknown as LiveDb;
    const db = g.__bwDemoDb();
    return {
      fee: Number(db.events.find((e) => e.id === gig)!.fee),
      status: db.events.find((e) => e.id === gig)!.status,
      lineup: Object.fromEntries(db.event_members.filter((m) => m.event_id === gig).map((m) => [String(m.user_id), `${m.status}:${Number(m.fee)}`])),
      told: JSON.stringify([db.notifications.filter((n) => n.reference_id === gig), g.__bwDemoNotifications ?? []]),
    };
  }, TECH);

test('someone another admin added while the Edit page was open stays, with their yes', async ({ app }) => {
  await gigAt1500(app, true);
  await openEditPage(app);
  const before = await now(app);
  expect(before.lineup[SAM]).toBeUndefined();
  await meanwhile(app, { add: SAM });
  await save(app);
  await expect(app.page.getByText(app.t('Saved. {name} was added meanwhile and stays on the lineup.', { name: 'Sam O.' }))).toBeVisible();
  const after = await now(app);
  expect(after.lineup[SAM]).toBe('confirmed:300');
  expect(after.told).toBe(before.told);
});

test('someone another admin took off while the Edit page was open is not put back', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await meanwhile(app, { off: SAM });
  await save(app);
  await expect(app.page.getByText(app.t('Event updated!'))).toBeVisible();
  expect((await now(app)).lineup[SAM]).toBeUndefined();
});

test('fees another admin changed while the Edit page was open stay, when the form left them alone', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await meanwhile(app, { gigFee: 1800, martaFee: 320 });
  await save(app);
  await expect(app.page.getByText(app.t('Event updated!'))).toBeVisible();
  const after = await now(app);
  expect(after.fee).toBe(1800);
  expect(after.lineup[MARTA]).toBe('confirmed:320');
});

test('a fee typed on the Edit page is saved, with the gig total', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await typeMartasFee(app, '280');
  await save(app);
  await expect(app.page.getByText(app.t('Event updated!'))).toBeVisible();
  const after = await now(app);
  expect(after.lineup[MARTA]).toBe('confirmed:280');
  expect(after.fee).toBe(1530);
});

test('a fee typed over one another admin just changed is refused, and says so', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await typeMartasFee(app, '280');
  await meanwhile(app, { martaFee: 320 });
  await save(app);
  await expect(app.page.getByText(feesKept)).toBeVisible();
  expect((await now(app)).lineup[MARTA]).toBe('confirmed:320');
  // What was typed is kept, to be typed again: in "Not saved".
  expect(await notSaved(app)).toContain('Marta C.: $280');
});

test('the fees and the setlist, both changed elsewhere meanwhile: both are said, and the fee typed is kept', async ({ app }) => {
  await gigAt1500(app);
  await app.editDb((db) => {
    db.setlist_songs.push({ id: '10000996-0000-4000-8000-000000000996', setlist_id: SETLIST, song_id: db.songs[0].id, position: 2, set_number: 1, notes: null, created_at: db.songs[0].created_at });
  });
  await openEditPage(app);
  await typeMartasFee(app, '280');
  await meanwhile(app, { martaFee: 320, song: true });
  await save(app);
  await expect(app.page.getByText(feesKept)).toBeVisible();
  await expect(app.page.getByText(/Someone else changed the setlist meanwhile/)).toBeVisible();
  await app.check('Edit page: fees and setlist changed elsewhere');
  expect((await now(app)).lineup[MARTA]).toBe('confirmed:320');
  expect(await notSaved(app)).toContain('Marta C.: $280');
});

test('offline: who was added meanwhile stays, and the fee typed is saved once back online', async ({ app }) => {
  await gigAt1500(app, true);
  await openEditPage(app);
  await typeMartasFee(app, '280');
  await app.page.context().setOffline(true);
  await save(app);
  await meanwhile(app, { add: SAM });
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await now(app)).lineup[MARTA], { timeout: 20_000 }).toBe('confirmed:280');
  await app.settle();
  expect((await now(app)).lineup[SAM]).toBe('confirmed:300');
});

test('a gig cancelled while its Edit page was open stays cancelled; it is said, and put back on apart', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await typeMartasFee(app, '280');
  await meanwhile(app, { status: 'cancelled' });
  await app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last().click();
  await expect(app.page.getByText(app.t('This event was canceled meanwhile, so your changes weren’t saved. They’re still here.'))).toBeVisible();
  await app.check('Edit page: the gig was cancelled meanwhile');
  expect(await now(app)).toMatchObject({ status: 'cancelled', lineup: { [MARTA]: 'confirmed:250' } });
  // What was typed is still there; back on first, then saved.
  await expect(app.page.getByLabel(app.t('Fee for {name}', { name: 'Marta C.' })).filter({ visible: true }).last()).toHaveValue('280');
  await app.page.getByRole('button', { name: app.t('Put the gig back') }).filter({ visible: true }).last().click();
  await expect.poll(async () => (await now(app)).status).toBe('confirmed');
  expect((await now(app)).lineup[MARTA]).toBe('confirmed:250');
  await save(app);
  await expect.poll(async () => (await now(app)).lineup[MARTA]).toBe('confirmed:280');
});

test('edited with no signal, cancelled meanwhile: it stays cancelled when the edit is sent', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await typeMartasFee(app, '280');
  await app.page.context().setOffline(true);
  await save(app);
  await meanwhile(app, { status: 'cancelled' });
  await app.page.context().setOffline(false);
  await expect(app.page.getByText(/ was canceled meanwhile, so your changes weren’t saved\./).first()).toBeVisible({ timeout: 20_000 });
  expect(await now(app)).toMatchObject({ status: 'cancelled', lineup: { [MARTA]: 'confirmed:250' } });
});

const samsBox = (app: App) => app.page.getByRole('checkbox').filter({ hasText: 'Sam O.', visible: true }).last();
/** Sam ticked or unticked in the form's lineup. */
async function tickSam(app: App, on: boolean) {
  if (!(await samsBox(app).count())) await app.page.getByRole('button', { name: new RegExp(app.t('Band & compensation'), 'i') }).filter({ visible: true }).last().click();
  await samsBox(app).click();
  await expect(samsBox(app)).toBeChecked({ checked: on });
}
async function typeNotes(app: App, text: string) {
  const field = app.page.locator('#event-band-notes').filter({ visible: true }).last();
  if (!(await field.count())) await app.page.getByRole('button', { name: new RegExp(app.t('Notes'), 'i') }).filter({ visible: true }).last().click();
  await field.fill(text);
}
/** How many times Sam was told they are off the gig. */
const samToldOff = (app: App) =>
  app.page.evaluate(
    ({ sam }) => (globalThis as unknown as LiveDb).__bwDemoDb().notifications.filter((n) => n.user_id === sam && (n.data as Row | null)?.kind === 'lineup_removed').length,
    { sam: SAM },
  );

test('taken off, the gig refused, ticked again and saved: they are back on the lineup', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await tickSam(app, false);
  // Something of the gig itself too: only what was changed is written, so only then can the gig be refused.
  await typeNotes(app, 'Load in from the back door');
  await setWriteFaults(app, { events: 'refuse' });
  const button = app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last();
  await button.click();
  await expect.poll(async () => (await now(app)).lineup[SAM]).toBeUndefined();
  await expect(app.page.locator('[data-bw-toast-live] .bw-toast').first()).toBeVisible();
  await expect(button).toBeVisible();
  await setWriteFaults(app, {});
  await tickSam(app, true);
  await save(app);
  await expect.poll(async () => (await now(app)).lineup[SAM]).toMatch(/^pending:/);
  const { fee, lineup } = await now(app);
  // The total is the one on the page: Sam's fee taken off, then put back.
  expect(fee).toBe(1250 + Number(lineup[SAM].split(':')[1]));
});

test('taken off with no signal: told once, when the edit is sent', async ({ app }) => {
  await gigAt1500(app);
  await openEditPage(app);
  await tickSam(app, false);
  await app.page.context().setOffline(true);
  await save(app);
  expect(await samToldOff(app)).toBe(0);
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await now(app)).lineup[SAM], { timeout: 20_000 }).toBeUndefined();
  await expect.poll(() => samToldOff(app)).toBe(1);
});

test('added here and by another admin with another fee: theirs stays, and it is said', async ({ app }) => {
  await gigAt1500(app, true);
  await openEditPage(app);
  await tickSam(app, true);
  await app.page.getByLabel(/^Fee for Sam\b/).filter({ visible: true }).last().fill('280');
  await meanwhile(app, { add: SAM });
  await save(app);
  await expect(app.page.getByText(/Someone else added Sam.* meanwhile with another fee: theirs stays\./)).toBeVisible();
  await app.check('Edit page: added by another admin with another fee');
  expect((await now(app)).lineup[SAM]).toBe('confirmed:300');
});

for (const confirmed of [false, true]) {
  test(`a tentative date edited ${confirmed ? 'while another admin confirms it stays confirmed' : 'stays tentative'}`, async ({ app }) => {
    const row = () =>
      app.page.evaluate((title) => {
        const e = (globalThis as unknown as LiveDb).__bwDemoDb().events.find((x) => x.title === title)!;
        return { status: e.status, event_type: e.event_type };
      }, SEED.tentativeGig);
    await openEvent(app, SEED.tentativeGig);
    const before = await row();
    expect(before.status).toBe('tentative');
    await eventOption(app, 'Edit quote');
    await expect(app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last()).toBeVisible();
    await app.settle();
    if (confirmed) {
      await app.page.evaluate((title) => {
        (globalThis as unknown as LiveDb).__bwDemoDb().events.find((x) => x.title === title)!.status = 'confirmed';
      }, SEED.tentativeGig);
    }
    await save(app);
    await expect(app.page.getByText(app.t('Event updated!'))).toBeVisible();
    expect(await row()).toEqual({ ...before, status: confirmed ? 'confirmed' : 'tentative' });
  });
}
