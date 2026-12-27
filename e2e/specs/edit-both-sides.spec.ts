import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { openEvent, escapeRe, eventDetail, eventOption, SEED } from '../support/flows';
import { openHubPage } from '../support/hub';
import { EVENT_IDS, editSheet, saveSheet, sectionEdit } from '../support/event';

/**
 * Two admins edit the same event (second audit E1). A save writes only what was changed here: what the
 * other admin changed meanwhile stays. The same field changed on both sides is asked, or, sent later from
 * the queue, kept in "Not saved" with both versions. The Edit page used to write its whole form back.
 */
const TECH = '1000025d-0000-4000-8000-000000000605';
const SETLIST = '10000999-0000-4000-8000-000000000999';
const MARTA = '10000002-0000-4000-8000-000000000002';
type Row = Record<string, any>;
type LiveDb = { __bwDemoDb: () => Record<string, Row[]> };

/** Its setlist has a row with no song, so the EDIT of the setlist opens the full Edit page. */
async function openEditPage(app: App) {
  await app.editDb((db) => {
    const e = db.events.find((x) => x.id === TECH)!;
    Object.assign(e, { setlist_id: SETLIST, fee: 1500, notes: 'Side door' });
    db.setlists.push({ id: SETLIST, band_id: db.bands[0].id, name: 'Afterparty set', description: null, is_template: false, song_count: 1, total_duration_seconds: 0, created_by: e.created_by, created_at: e.created_at, updated_at: e.created_at });
    db.setlist_songs.push({ id: '10000998-0000-4000-8000-000000000998', setlist_id: SETLIST, song_id: null, position: 1, set_number: 1, notes: null, created_at: e.created_at });
    for (const m of db.event_members) if (m.event_id === TECH) m.fee = 250;
  });
  await openEvent(app, SEED.corporateGig);
  const tab = eventDetail(app).getByRole('tab', { name: new RegExp(`^${app.t('Setlist')}$`, 'i') });
  await expect(eventDetail(app).getByRole('tablist').or(sectionEdit(app, 'SETLIST')).first()).toBeVisible();
  if (await tab.count()) await tab.click();
  await sectionEdit(app, 'SETLIST').click();
  await expect(saveButton(app)).toBeVisible();
  await app.settle();
}
const saveButton = (app: App) => app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true }).last();
const closed = (app: App) => expect(app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).filter({ visible: true })).toHaveCount(0);
const notesField = (app: App) => app.page.locator('#event-band-notes').filter({ visible: true }).last();
async function typeNotes(app: App, text: string) {
  if (!(await notesField(app).count())) await app.page.getByRole('button', { name: new RegExp(app.t('Notes'), 'i') }).filter({ visible: true }).last().click();
  await notesField(app).fill(text);
}

/** The other admin, meanwhile: the demo's own data, without a reload. */
const theySave = (app: App, id: string, patch: Row) =>
  app.page.evaluate(({ id, patch }) => {
    const db = (globalThis as unknown as LiveDb).__bwDemoDb();
    Object.assign(db.events.find((e) => e.id === id)!, patch, { updated_at: new Date(Date.now() + 1).toISOString() });
  }, { id, patch });
const eventNow = (app: App, id: string): Promise<Row> =>
  app.page.evaluate((x) => ({ ...(globalThis as unknown as LiveDb).__bwDemoDb().events.find((e) => e.id === x)! }), id);
const copiesOf = (app: App, id: string): Promise<Row[]> =>
  app.page.evaluate((x) => (globalThis as unknown as LiveDb).__bwDemoDb().events.filter((e) => e.parent_event_id === x).map((e) => ({ ...e })), id);
const hm = (v: unknown) => String(v ?? '').slice(0, 5);

/** For a look, next to the results. */
const shot = (app: App, name = 'question') => app.page.screenshot({ path: `e2e/.results/shots/${name.replace(/\W+/g, '-')}-${test.info().project.name}.png` });

const question = (app: App): Locator => editSheet(app, 'Which one stays?');
async function pick(app: App, side: 'Yours' | 'Theirs', screen?: string) {
  const sheet = question(app);
  await expect(sheet).toBeVisible();
  await app.settle();
  await expect(sheet.getByRole('button', { name: app.t('Save'), exact: true })).toBeDisabled();
  if (screen) await app.check(screen);
  await shot(app, screen);
  await sheet.getByRole('radio', { name: new RegExp(`^${app.t(side)}`) }).click();
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toBeHidden();
}

test('Edit page: the notes changed here, the day and the name there: all of it stays', async ({ app }) => {
  await openEditPage(app);
  const was = await eventNow(app, TECH);
  await typeNotes(app, 'Bring the small PA');
  await theySave(app, TECH, { event_date: '2026-12-13', date: '2026-12-13', title: 'Tech Summit Late Party', venue_name: 'Westlight' });
  await saveButton(app).click();
  await closed(app);
  await expect(app.page.getByText(app.t('Event updated!'))).toBeVisible();
  expect(await eventNow(app, TECH)).toMatchObject({ notes: 'Bring the small PA', event_date: '2026-12-13', title: 'Tech Summit Late Party', venue_name: 'Westlight', status: was.status });
});

for (const side of ['Yours', 'Theirs'] as const) {
  test(`${side === 'Yours' ? '@smoke ' : ''}Edit page: the notes changed on both sides are asked: ${side}`, async ({ app }) => {
    await openEditPage(app);
    await typeNotes(app, 'Bring the small PA');
    await theySave(app, TECH, { notes: 'Load in from Kent Ave' });
    await saveButton(app).click();
    await pick(app, side, 'Edit page: which notes stay');
    await closed(app);
    expect((await eventNow(app, TECH)).notes).toBe(side === 'Yours' ? 'Bring the small PA' : 'Load in from Kent Ave');
  });
}

test('Edit page: going back from the question saves nothing and keeps what was typed', async ({ app }) => {
  await openEditPage(app);
  await typeNotes(app, 'Bring the small PA');
  await theySave(app, TECH, { notes: 'Load in from Kent Ave' });
  await saveButton(app).click();
  await question(app).getByRole('button', { name: app.t('Go back') }).click();
  await expect(question(app)).toBeHidden();
  await expect(notesField(app)).toHaveValue('Bring the small PA');
  expect((await eventNow(app, TECH)).notes).toBe('Load in from Kent Ave');
});

test('Edit page, no signal: the notes go in when it is back, over the new day set there', async ({ app }) => {
  await openEditPage(app);
  await typeNotes(app, 'Bring the small PA');
  await app.page.context().setOffline(true);
  await saveButton(app).click();
  await closed(app);
  await theySave(app, TECH, { event_date: '2026-12-13', date: '2026-12-13' });
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await eventNow(app, TECH)).notes, { timeout: 20_000 }).toBe('Bring the small PA');
  expect((await eventNow(app, TECH)).event_date).toBe('2026-12-13');
});

test('@smoke Edit page, no signal: the same field there too: "Not saved" has both, and Use mine sends it', async ({ app }) => {
  await openEditPage(app);
  await typeNotes(app, 'Bring the small PA');
  await app.page.context().setOffline(true);
  await saveButton(app).click();
  await closed(app);
  await theySave(app, TECH, { notes: 'Load in from Kent Ave' });
  await app.page.context().setOffline(false);
  const mine = app.page.getByRole('button', { name: app.t('Use mine') }).filter({ visible: true });
  await expect(app.page.getByText(/was changed elsewhere too, so part of your changes wasn’t saved/).first()).toBeVisible({ timeout: 20_000 });
  expect((await eventNow(app, TECH)).notes).toBe('Load in from Kent Ave');
  // Both are kept in Settings › Offline & live.
  await openHubPage(app, 'Settings & account');
  const section = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Offline & live'))}`) }).filter({ visible: true }).first();
  await section.scrollIntoViewIfNeeded();
  if ((await section.getAttribute('aria-expanded')) !== 'true') await section.click();
  await expect(mine.last()).toBeVisible();
  await mine.last().scrollIntoViewIfNeeded();
  await expect(app.page.getByText('Load in from Kent Ave').filter({ visible: true }).last()).toBeVisible();
  await app.check('Not saved: both versions of the notes');
  await shot(app, 'Not saved');
  await mine.last().click();
  await expect.poll(async () => (await eventNow(app, TECH)).notes, { timeout: 20_000 }).toBe('Bring the small PA');
});

test('Edit page: a fee typed for someone taken off meanwhile does not raise the gig’s', async ({ app }) => {
  await openEditPage(app);
  const field = app.page.getByLabel(app.t('Fee for {name}', { name: 'Marta C.' })).filter({ visible: true }).last();
  if (!(await field.count())) await app.page.getByRole('button', { name: new RegExp(app.t('Band & compensation'), 'i') }).filter({ visible: true }).last().click();
  await field.fill('300');
  await app.page.evaluate(({ gig, who }) => {
    const db = (globalThis as unknown as LiveDb).__bwDemoDb();
    db.event_members.splice(db.event_members.findIndex((m) => m.event_id === gig && m.user_id === who), 1);
  }, { gig: TECH, who: MARTA });
  await saveButton(app).click();
  await closed(app);
  await expect(app.page.getByText(/Someone else changed the fees of .* meanwhile, so yours weren’t saved/)).toBeVisible();
  expect(Number((await eventNow(app, TECH)).fee)).toBe(1500);
});

async function openTimes(app: App, title: string): Promise<Locator> {
  await openEvent(app, title);
  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}
async function pickDay(app: App, sheet: Locator, shortcut: 'Tomorrow' | 'Weekend' = 'Weekend') {
  await sheet.locator('#ovw-date').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t(shortcut), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}`) }).filter({ visible: true }).last().click();
  await app.settle();
}

for (const side of ['Yours', 'Theirs'] as const) {
  test(`a card: a new day here and a new time there are one choice: ${side}`, async ({ app }) => {
    const sheet = await openTimes(app, SEED.wedding);
    const was = await eventNow(app, EVENT_IDS.wedding);
    // The wedding is on a Saturday already.
    await pickDay(app, sheet, 'Tomorrow');
    await theySave(app, EVENT_IDS.wedding, { start_time: '18:30' });
    await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await pick(app, side, 'a card: which date and time stay');
    await expect(sheet).toBeHidden();
    const now = await eventNow(app, EVENT_IDS.wedding);
    if (side === 'Yours') {
      expect(now.event_date).not.toBe(was.event_date);
      expect(hm(now.start_time)).toBe(hm(was.start_time));
    } else {
      expect(now.event_date).toBe(was.event_date);
      expect(hm(now.start_time)).toBe('18:30');
    }
  });
}

test.describe('a repeating rehearsal', () => {
  const ID = EVENT_IDS.weeklyRehearsal;
  test.beforeEach(async ({ app }) => {
    await app.editDb((db) => {
      const e = (db.events as Row[]).find((x) => x.id === ID)!;
      Object.assign(e, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
    });
  });

  test('the whole series moved here, its place changed there: both stay', async ({ app }) => {
    const sheet = await openTimes(app, SEED.rehearsalTomorrow);
    const was = await eventNow(app, ID);
    await pickDay(app, sheet);
    await sheet.getByRole('radio', { name: app.t('The whole series'), exact: true }).click();
    await theySave(app, ID, { venue_name: 'Gowanus Rooms' });
    await saveSheet(app, sheet);
    const now = await eventNow(app, ID);
    expect(now.venue_name).toBe('Gowanus Rooms');
    expect(now.event_date).not.toBe(was.event_date);
  });

  test('the whole series moved here and there: asked', async ({ app }) => {
    const sheet = await openTimes(app, SEED.rehearsalTomorrow);
    await pickDay(app, sheet);
    await sheet.getByRole('radio', { name: app.t('The whole series'), exact: true }).click();
    await theySave(app, ID, { event_date: '2026-11-19', date: '2026-11-19' });
    await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await pick(app, 'Theirs', 'a series: which day stays');
    expect((await eventNow(app, ID)).event_date).toBe('2026-11-19');
  });

  for (const side of ['Yours', 'Theirs'] as const) {
    test(`only this date moved here, the series given a new time there: ${side}`, async ({ app }) => {
      const sheet = await openTimes(app, SEED.rehearsalTomorrow);
      const was = await eventNow(app, ID);
      await pickDay(app, sheet);
      await sheet.getByRole('radio', { name: app.t('Only this date'), exact: true }).click();
      await theySave(app, ID, { start_time: '17:15' });
      await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
      await pick(app, side);
      await expect(sheet).toBeHidden();
      const [copy] = await copiesOf(app, ID);
      expect(hm(copy?.start_time)).toBe(side === 'Yours' ? hm(was.start_time) : '17:15');
      // The series keeps its day and the time set there.
      const now = await eventNow(app, ID);
      expect([now.event_date, hm(now.start_time)]).toEqual([was.event_date, '17:15']);
    });
  }

  test('only this date moved here, the series’ place changed there: nothing to ask, the date has the new place', async ({ app }) => {
    const sheet = await openTimes(app, SEED.rehearsalTomorrow);
    await pickDay(app, sheet);
    await sheet.getByRole('radio', { name: app.t('Only this date'), exact: true }).click();
    await theySave(app, ID, { venue_name: 'Gowanus Rooms' });
    await saveSheet(app, sheet);
    const [copy] = await copiesOf(app, ID);
    expect(copy?.venue_name).toBe('Gowanus Rooms');
  });
});
