import type { Page } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { liveOptions, openEvent, SEED } from '../support/flows';
import { holdStop } from '../support/live';
import { ask, big, hold, member, state } from '../support/liveBand';

/**
 * Follow the leader (plan live-offline-and-tempo §4.1–4.2), as everybody has Live now.
 * The leader presses Play on their phone; a member's phone, on the same clock, is
 * counted in and lights the same line at the same moment. Sync the band here (a line
 * held), Hold and Stop reach it too.
 */

const DB = 'bw-demo-db-v7';
// 4/4 at 120: a bar is 2 s. Verse 4 bars, Chorus 4 bars.
const CHART = {
  v: 1,
  source: 'ireal',
  title: 'Superstition',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }, { chords: ['F'] }, { chords: ['C'] }] },
  ],
};
const LYRICS = '# Verse\n[C]Walking down to Canal [F]Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on [G]tight\n[F]Hold on, the [C]night';

/** Tonight's gig's first song (Superstition) gets a BPM, a chart and lyrics; the song view is Lyrics & chords. */
async function openWithSong(app: App) {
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
      localStorage.setItem('bw-song-view', 'chords');
    },
    { k: DB, chart: CHART, lyrics: LYRICS },
  );
  await app.open();
}

/** Live on tonight's gig: it opens on the first song. */
async function openLiveSong(app: App) {
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

/** Records each line of the song as it lights, with when (ms since epoch on this page's clock, the playhead's). */
const recordLines = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __lit: { line: string; at: number }[] };
    w.__lit = [];
    const read = () => {
      const line = document.querySelector('[data-line][data-follow-now]')?.getAttribute('data-line') ?? '';
      if (line && w.__lit[w.__lit.length - 1]?.line !== line) w.__lit.push({ line, at: performance.timeOrigin + performance.now() });
    };
    read();
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-follow-now'] });
  });
const linesSeen = (page: Page) => page.evaluate(() => (window as unknown as { __lit: { line: string; at: number }[] }).__lit);
/** The line lit on a phone (in Laptop pose a copy of the song lies under the two halves: both light it). */
const lit = (page: Page, line: string) => page.locator(`[data-line="${line}"][data-follow-now]`).filter({ visible: true }).first();

test.describe('Follow the leader on two devices, one clock', () => {
  test.use({ autoOpen: false });

  test('Play: both phones light the same line at the same moment; Sync the band here, Hold and Stop reach the member', async ({ app }) => {
    test.slow();
    await openWithSong(app);
    await openLiveSong(app);
    const lead = app.page;
    await state(lead, 'play');
    await expect(lead.locator('[data-follow-now]')).toHaveCount(0);
    await app.check('live, the leader before Play');

    const page = await member(app, SEED.gigToday);
    await state(page, 'following');
    // Members don't drive it.
    await expect(page.getByRole('button', { name: app.t('Play: count in the band, then the song starts'), exact: true })).toHaveCount(0);

    await recordLines(lead);
    await recordLines(page);
    await big(lead).click();
    await state(lead, 'going');
    // Two bars of count-in, then the verse; the chorus' first line, 4 bars later.
    await expect(lit(page, '1:0')).toBeVisible({ timeout: 25_000 });
    await expect(lit(lead, '1:0')).toBeVisible();
    const [seenLead, seenMember] = [await linesSeen(lead), await linesSeen(page)];
    for (const seen of [seenLead, seenMember]) expect(seen.map((s) => s.line).slice(0, 3)).toEqual(['0:0', '0:1', '1:0']);
    const at = (seen: { line: string; at: number }[], line: string) => seen.find((s) => s.line === line)!.at;
    for (const line of ['0:1', '1:0']) expect(Math.abs(at(seenLead, line) - at(seenMember, line)), `line ${line} on both phones`).toBeLessThan(150);
    // Two bars at 120 apart.
    expect(Math.abs(at(seenMember, '1:0') - at(seenMember, '0:1') - 4_000)).toBeLessThan(150);

    // Sync the band here: the leader holds the verse's first line and says yes, everyone is there.
    await hold(app, lead, '0:0');
    await ask(lead).getByRole('button', { name: app.t('Sync the band here'), exact: true }).click();
    await expect(lit(page, '0:0')).toBeVisible({ timeout: 5_000 });
    await expect(lit(lead, '0:0')).toBeVisible();

    // Hold, in Options: the verse again and again until the leader lets go.
    await liveOptions(app, lead.locator('[data-bw-stage]')).click();
    const tools = lead.locator('[data-v2-leader-tools]');
    await tools.getByRole('button', { name: app.t('Hold', { context: 'follow' }), exact: true }).click();
    await app.check('live, playing, a section held');
    // The verse is 8 s: past its end, both phones are in it again.
    await expect(lit(page, '0:1')).toBeVisible({ timeout: 15_000 });
    await expect(lit(page, '0:0')).toBeVisible({ timeout: 15_000 });
    await expect(lit(lead, '0:0')).toBeVisible();
    // Let go: the chorus comes.
    await tools.getByRole('button', { name: app.t('Let go'), exact: true }).click();
    await expect(lit(page, '1:0')).toBeVisible({ timeout: 25_000 });
    await lead.keyboard.press('Escape');

    // Stop, held: gone on both, the member back to waiting for the leader.
    await holdStop(app, lead);
    await state(lead, 'play');
    await expect(page.locator('[data-follow-now]')).toHaveCount(0, { timeout: 5_000 });
    await expect(lead.locator('[data-follow-now]')).toHaveCount(0);
    await state(page, 'following');
    await page.close();
  });
});
