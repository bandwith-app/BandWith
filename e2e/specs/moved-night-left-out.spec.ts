import { test, expect, type App } from '../fixtures';
import { SEED } from '../support/flows';

/**
 * Fourth walk, review: a night moved to another day is moved for everyone who reads the series, also a
 * member who said no to it or isn't on it: their list has no row for it, and the date read "canceled".
 */
test.use({ role: 'member' });

type Row = Record<string, any>;
const day = (n: number) => new Date(Date.parse('2026-11-16T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

/** The weekly rehearsal, tomorrow's date moved to the day after; my lineup row for that night: `mine`. */
async function moved(app: App, mine: 'none' | 'declined') {
  let seriesId = '';
  await app.editDb((db, { me }) => {
    const evs = db.events as Row[];
    const series = evs.find((e) => e.title === SEED.rehearsalTomorrow)!;
    seriesId = series.id;
    Object.assign(series, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: [day(1)] } });
    evs.push({ ...series, id: 'tmp-moved', event_date: day(2), date: day(2), moved_from: day(1), parent_event_id: series.id, is_recurring: false, recurrence_rule: null });
    const rows = db.event_members as Row[];
    for (const m of rows.filter((r) => r.event_id === series.id)) {
      if (m.user_id === me && mine === 'none') continue;
      rows.push({ ...m, id: `${m.id}-mv`, event_id: 'tmp-moved', status: m.user_id === me ? 'declined' : m.status });
    }
  });
  return seriesId;
}

for (const mine of ['none', 'declined'] as const) {
  test(`a moved night I ${mine === 'none' ? 'am not on' : 'said no to'} reads as moved, never canceled @smoke`, async ({ app }) => {
    const series = await moved(app, mine);
    await app.tab('Calendar');
    const line = app.page.getByText(new RegExp(app.t('Moved to {date}').replace('{date}', '.*Nov 18'), 'i')).filter({ visible: true }).first();
    await expect(line).toBeVisible();
    await expect(app.page.getByText(app.t('Date canceled'), { exact: false }).filter({ visible: true })).toHaveCount(0);
    // Not on it: plain words, nothing to tap. Who said no opens it as before.
    const quiet = app.page.getByTestId('series-moved').filter({ visible: true }).first();
    await expect(quiet.getByRole('button')).toHaveCount(mine === 'none' ? 0 : 1);
    // The series' page opened on the date it left (the "rehearsal canceled" push).
    await app.page.evaluate((detail) => window.dispatchEvent(new CustomEvent('push-navigate', { detail })), { screen: 'event', eventId: series, date: day(1) });
    await expect(app.page.getByRole('heading', { name: new RegExp(app.t('Moved to {date}').replace('{date}', '.*Nov 18'), 'i') }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByText(app.t('This date was canceled')).filter({ visible: true })).toHaveCount(0);
    const open = app.page.getByRole('button', { name: /^Open .*Nov 18/i }).filter({ visible: true });
    if (mine === 'none') await expect(open).toHaveCount(0);
    else await expect(open.first()).toBeVisible();
    await app.page.screenshot({ path: `e2e/.results/shots/moved-${mine}-${test.info().project.name}.png` });
  });
}
