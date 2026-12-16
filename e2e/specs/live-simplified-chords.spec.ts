import { test, expect, type App } from '../fixtures';
import { openEvent, SEED } from '../support/flows';

/**
 * "Simplified chords" (owner 12-16): a per-musician switch in Live's Options, off by default.
 * On, the passing chords (a beat or less) leave the chart and the lyric lines on this device
 * only; the chord before them rings on. Runs on every device profile (Duo postures included):
 * the switch row fits the sheet, and the chart keeps its other chords.
 */

const DB = 'bw-demo-db-v7';
const CHART = {
  v: 1,
  source: 'ireal',
  title: 'Superstition',
  time: '4/4',
  sections: [
    // G7 on beat 4 of bar 1: a passing chord. F and G take two beats each: not passing.
    { label: 'Verse', bars: [{ chords: ['C', '/', '/', 'G7'] }, { chords: ['F', 'G'] }, { chords: ['C'] }, { chords: ['C'] }] },
  ],
};
const LYRICS = '# Verse\n[C]Walking down to Canal Street\n[F]The train is [G]running [C]late';

async function openLive(app: App) {
  const { page } = app;
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate((k) => !!localStorage.getItem(k), DB), { timeout: 30_000 }).toBe(true);
  await page.evaluate(
    ({ k, chart, lyrics }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, { bpm: 120, time_signature: '4/4', chord_chart: chart, lyrics, line_timing: null, backing_track: false });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'structure');
      localStorage.setItem('bw-live-v2', 'on');
    },
    { k: DB, chart: CHART, lyrics: LYRICS },
  );
  await app.open();
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

const liveOptions = (app: App) =>
  app.page.locator('button[data-v2-options]').filter({ visible: true }).and(app.page.getByRole('button', { name: app.t('Options'), exact: true })).first();

test('@smoke Simplified chords: off by default; on, the one-beat chord leaves the chart on this device, remembered', async ({ app }) => {
  const { page } = app;
  await openLive(app);
  // The Superstition chart in Live (the first time it is drawn).
  const passing = page.locator('[data-bw-stage] [data-cell="0:0"] [data-chord="3"]').first();
  const held = page.locator('[data-bw-stage] [data-cell="0:1"] [data-chord="1"]').first();
  await expect(passing).toBeVisible({ timeout: 15_000 });

  await liveOptions(app).click();
  const sheet = page.getByRole('dialog', { name: app.t('Options') });
  const toggle = sheet.getByRole('switch', { name: new RegExp('^' + app.t('Simplified chords')) });
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  // The row fits the sheet on every device: nothing spills sideways, the switch is all on screen.
  const fit = await toggle.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const sheetBox = b.closest('[role="dialog"]')!.getBoundingClientRect();
    const spills = Array.from(b.querySelectorAll('*')).filter((el) => {
      const q = el.getBoundingClientRect();
      return q.width > 0 && (q.left < r.left - 0.5 || q.right > r.right + 0.5);
    }).length;
    return { spills, inside: r.left >= sheetBox.left - 0.5 && r.right <= sheetBox.right + 0.5, wide: b.scrollWidth <= b.clientWidth + 1 };
  });
  expect(fit).toEqual({ spills: 0, inside: true, wide: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: app.t('Close') }).click();
  await expect(sheet).toHaveCount(0);

  await expect(passing).toBeHidden();
  await expect(held).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('bw-simple-chords'))).toBe('1');

  // Off again: every chord is back.
  await liveOptions(app).click();
  await sheet.getByRole('switch', { name: new RegExp('^' + app.t('Simplified chords')) }).click();
  await sheet.getByRole('button', { name: app.t('Close') }).click();
  await expect(passing).toBeVisible();
});
