import { test, expect, type App } from '../fixtures';
import { eventDetail, SEED } from '../support/flows';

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
