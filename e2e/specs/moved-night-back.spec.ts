import { test, expect, type App } from '../fixtures';
import { eventDetail, openEventOptions, SEED } from '../support/flows';

/**
 * Last walk, Y1: "Restore" on the day a night was moved from brought that day back while the moved night
 * stayed: two rehearsals, nobody asked. A moved date is moved back, never restored.
 */
type Row = Record<string, any>;
const day = (n: number) => new Date(Date.parse('2026-11-16T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

/** The weekly rehearsal with tomorrow's date moved to the day after, and a later date canceled for real. */
async function moved(app: App) {
  let seriesId = '';
  await app.editDb((db) => {
    const evs = db.events as Row[];
    const series = evs.find((e) => e.title === SEED.rehearsalTomorrow)!;
    seriesId = series.id;
    Object.assign(series, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: [day(1), day(8)] } });
    evs.push({ ...series, id: 'tmp-moved', event_date: day(2), date: day(2), moved_from: day(1), parent_event_id: series.id, is_recurring: false, recurrence_rule: null });
    const rows = db.event_members as Row[];
    for (const m of rows.filter((r) => r.event_id === series.id)) rows.push({ ...m, id: `${m.id}-mv`, event_id: 'tmp-moved' });
  });
  return seriesId;
}

const open = (app: App, eventId: string, date: string) =>
  app.page.evaluate((detail) => window.dispatchEvent(new CustomEvent('push-navigate', { detail })), { screen: 'event', eventId, date });
const state = async (app: App, series: string) => {
  const db = (await app.readDb()) as Record<string, Row[]>;
  return {
    night: String(db.events.find((e) => e.id === 'tmp-moved')!.event_date).slice(0, 10),
    skips: db.events.find((e) => e.id === series)!.recurrence_rule.skip_dates as string[],
  };
};
const seen = (app: App, name: string | RegExp) => app.page.getByRole('button', { name }).filter({ visible: true });
const moveBack = (app: App) => new RegExp(`^${app.t('Move it back to {date}').replace('{date}', '.*Nov 17')}$`, 'i');

test('the series page moves a moved night back: one rehearsal, no "Restore" @smoke @ipad-portrait', async ({ app }) => {
  const series = await moved(app);
  await open(app, series, day(15));
  const list = app.page.getByTestId('ed-deleted-dates').filter({ visible: true }).first();
  await list.scrollIntoViewIfNeeded();
  // The canceled date keeps Restore; the moved one has none.
  await expect(list.getByRole('button', { name: new RegExp(`^${app.t('Restore {date}').replace('{date}', '.*Nov 24')}$`) })).toBeVisible();
  await expect(list.getByRole('button', { name: new RegExp(`^${app.t('Restore {date}').replace('{date}', '.*Nov 17')}$`) })).toHaveCount(0);
  await app.page.screenshot({ path: `e2e/.results/shots/y1-list-${test.info().project.name}.png` });
  await list.getByRole('button', { name: moveBack(app) }).click();
  await expect.poll(() => state(app, series)).toEqual({ night: day(1), skips: [day(1), day(8)] });
  await expect(list.getByText(/Nov 17/)).toHaveCount(0);
  await expect(app.page.getByText(/Moved to/).filter({ visible: true })).toHaveCount(0);
  await app.page.screenshot({ path: `e2e/.results/shots/y1-back-${test.info().project.name}.png` });
});

test('the old date’s page moves it back and opens the night itself @smoke @ipad-portrait', async ({ app }) => {
  const series = await moved(app);
  await open(app, series, day(1));
  const banner = app.page.getByTestId('ed-date-cancelled').filter({ visible: true }).first();
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('button', { name: app.t('Restore this date') })).toHaveCount(0);
  await app.page.screenshot({ path: `e2e/.results/shots/y1-old-${test.info().project.name}.png` });
  await banner.getByRole('button', { name: moveBack(app) }).click();
  await expect.poll(() => state(app, series)).toEqual({ night: day(1), skips: [day(1), day(8)] });
  await expect(app.page.getByTestId('ed-date-cancelled').filter({ visible: true })).toHaveCount(0);
  await expect(app.page.getByText(/Moved to/).filter({ visible: true })).toHaveCount(0);
});

test('with no signal the move back waits like any change of day @smoke', async ({ app }) => {
  const series = await moved(app);
  await open(app, series, day(15));
  const list = app.page.getByTestId('ed-deleted-dates').filter({ visible: true }).first();
  await list.scrollIntoViewIfNeeded();
  await app.page.context().setOffline(true);
  await list.getByRole('button', { name: moveBack(app) }).click();
  await expect(app.page.getByText(app.t('Saved offline · Will sync when connected')).first()).toBeVisible();
  // Here at once, as it will be: not listed as moved any more.
  await expect(list.getByRole('button', { name: moveBack(app) })).toHaveCount(0);
  await app.page.context().setOffline(false);
  await expect.poll(() => state(app, series), { timeout: 20_000 }).toEqual({ night: day(1), skips: [day(1), day(8)] });
});

// Y5: the page of a date that left still showed the answers, the songs and Live, as for a rehearsal that is on.
for (const [what, n] of [['moved', 1], ['canceled', 8]] as const) {
  test(`the page of a ${what} date shows only what is true there @smoke @ipad-portrait`, async ({ app }) => {
    const series = await moved(app);
    await open(app, series, day(n));
    await expect(app.page.getByTestId('ed-date-cancelled').filter({ visible: true }).first()).toBeVisible();
    await app.settle();
    await app.page.screenshot({ path: `e2e/.results/shots/y5-${what}-${test.info().project.name}.png` });
    await expect(app.page.getByTestId('tile-lineup').filter({ visible: true })).toHaveCount(0);
    await expect(app.page.getByText(/Songs for|Going \d/).filter({ visible: true })).toHaveCount(0);
    // On the event's own page (Home under it has its own Live), and no hours or way there for a date that left.
    await expect(eventDetail(app).getByRole('button', { name: /^(Open )?Live/i })).toHaveCount(0);
    await expect(eventDetail(app).getByRole('button', { name: /^Directions/i })).toHaveCount(0);
    await expect(eventDetail(app).getByText(/\d (PM|AM)\s*[–-]/).filter({ visible: true }).and(app.page.locator('header *'))).toHaveCount(0);
    await expect(app.page.getByTestId('ed-answer-bar')).toHaveCount(0);
  });
}

// Sixth walk, F8: a moved night came with its songs, notes and people, and none of the to-dos.
const HORNS = 'Learn horn lines for "I Wish"';
const MIXER = 'Bring the new in-ear mixer';
const BEFORE = 'Slower second verse';
const AFTER = 'Count the ending in four';
const note = (series: string, id: string, eventId: string, date: string, body: string) => ({
  id, band_id: '', event_id: eventId || series, occurrence_date: date, session_id: null, song_id: null, song_title: null, preset: null,
  section: null, line: null, body, scope: 'band', status: 'open', marked_at_s: null, created_by: '', ok_by: null, ok_at: null,
  created_at: '2026-11-15T12:00:00.000Z', updated_at: '2026-11-15T12:00:00.000Z',
});
async function withNotes(app: App, series: string) {
  await app.editDb((db) => {
    const s = (db.events as Row[]).find((e) => e.id === series)!;
    const rows = [note(series, '30000000-0000-4000-8000-000000000a01', series, day(1), BEFORE), note(series, '30000000-0000-4000-8000-000000000a02', 'tmp-moved', day(2), AFTER)];
    db.rehearsal_notes = rows.map((r) => ({ ...r, band_id: s.band_id, created_by: s.created_by }));
    db.rehearsal_note_assignees = [];
  });
}
const tasks = async (app: App) => (((await app.readDb()) as Record<string, Row[]>).rehearsal_tasks ?? []).map((x) => [x.event_id, x.title, !!x.is_completed]);
const text = (app: App, s: string) => eventDetail(app).getByText(s, { exact: false }).filter({ visible: true });

test('a moved night has its to-dos and notes, and keeps them when it is moved back: nothing doubled @smoke @ipad-portrait', async ({ app }) => {
  const series = await moved(app);
  await withNotes(app, series);
  const before = await tasks(app);
  await open(app, 'tmp-moved', day(2));
  await expect(text(app, HORNS).first()).toBeVisible();
  await expect(text(app, MIXER).first()).toBeVisible();
  await expect(text(app, BEFORE).first()).toBeVisible();
  await expect(text(app, AFTER).first()).toBeVisible();
  await eventDetail(app).getByRole('checkbox', { name: new RegExp('horn lines') }).filter({ visible: true }).first().click();
  const ticked = before.map(([e, t, done]) => [e, t, t === HORNS ? true : done]);
  await expect.poll(() => tasks(app)).toEqual(ticked);
  await app.page.screenshot({ path: `e2e/.results/shots/f8-night-${test.info().project.name}.png`, fullPage: true });

  await open(app, series, day(1));
  await app.page.getByTestId('ed-date-cancelled').filter({ visible: true }).first().getByRole('button', { name: moveBack(app) }).click();
  await expect.poll(async () => (await state(app, series)).night).toBe(day(1));
  await expect(text(app, HORNS).first()).toBeVisible();
  await expect(text(app, BEFORE).first()).toBeVisible();
  await expect(text(app, AFTER).first()).toBeVisible();
  await expect(eventDetail(app).getByRole('checkbox', { name: new RegExp('horn lines') }).filter({ visible: true }).first()).toBeChecked();
  expect(await tasks(app)).toEqual(ticked);
});

// F9: moved back, its row had no end time and no menu.
test('a night moved back reads like every other date in the series list, with its menu @smoke @ipad-portrait', async ({ app }) => {
  const series = await moved(app);
  await open(app, series, day(15));
  const list = app.page.getByTestId('ed-deleted-dates').filter({ visible: true }).first();
  await list.scrollIntoViewIfNeeded();
  await list.getByRole('button', { name: moveBack(app) }).click();
  await expect.poll(async () => (await state(app, series)).night).toBe(day(1));
  const rows = app.page.getByTestId('series-upcoming-dates').filter({ visible: true }).first().getByRole('listitem');
  const back = rows.filter({ hasText: 'Nov 17' });
  await back.scrollIntoViewIfNeeded();
  const range = /\d{1,2}(:\d\d)? ?(AM|PM)?\s*[–-]\s*\d{1,2}(:\d\d)? ?(AM|PM)/;
  await expect(rows.filter({ hasText: 'Dec 8' })).toContainText(range);
  await expect(back).toContainText(range);
  await app.page.screenshot({ path: `e2e/.results/shots/f9-list-${test.info().project.name}.png` });
  const options = back.getByRole('button', { name: new RegExp(`^${app.t('Options for {date}').replace('{date}', '.*Nov 17')}`) });
  await options.click();
  await app.page.getByRole('button', { name: app.t('Cancel this date') }).filter({ visible: true }).last().click();
  // Its own page, asking, with the day named.
  await expect(app.page.getByRole('dialog', { name: /Nov 17/ }).filter({ visible: true }).last()).toBeVisible();
});

// F10: calling off a moved night asked about the series' title, with no day.
test('calling off a moved night names the day it is on @smoke @ipad-portrait', async ({ app }) => {
  await moved(app);
  await open(app, 'tmp-moved', day(2));
  await app.settle();
  const sheet = await openEventOptions(app);
  await sheet.getByRole('button', { name: app.t('Delete this rehearsal') }).click();
  await expect(app.page.getByRole('dialog', { name: /Nov 18/ }).filter({ visible: true }).last()).toBeVisible();
});

test('"Move this date" on a night’s row opens that night’s date and times @smoke', async ({ app }) => {
  const series = await moved(app);
  await open(app, series, day(15));
  const row = app.page.getByTestId('series-upcoming-dates').filter({ visible: true }).first().getByRole('listitem').filter({ hasText: 'Nov 18' });
  await row.scrollIntoViewIfNeeded();
  await app.settle();
  await row.getByRole('button', { name: new RegExp(`^${app.t('Options for {date}').replace('{date}', '.*Nov 18')}`) }).click();
  await app.page.getByRole('button', { name: app.t('Move this date') }).filter({ visible: true }).last().click();
  await expect(eventDetail(app).getByText(/Moved from .*Nov 17/).filter({ visible: true }).first()).toBeVisible();
  // The night's own sheet, with its date in it.
  await expect(app.page.getByRole('dialog').filter({ hasText: /Nov 18, 2026/ }).filter({ visible: true }).last()).toBeVisible();
  await app.page.screenshot({ path: `e2e/.results/shots/f9-move-${test.info().project.name}.png` });
});
