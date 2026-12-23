import type { Page } from '@playwright/test';
import { expect, closeUrgentPopup, type App } from '../fixtures';
import { openEvent } from './flows';
import { openWithFocusSongs } from './live';
import { settle } from './settle';
import { pressItself, tabScreenUp, type TabName } from './tabs';

/** Live with a song that can be followed (chords, lyrics, 120 BPM), and a member's phone beside the leader's. */
const DB = 'bw-demo-db-v7';
const SONG = 'Paper Boats';
const bars = (...c: string[]) => c.map((x) => ({ chords: [x] }));
// 4/4 at 120: a bar is 2 s.
const CHART = {
  v: 1,
  source: 'ireal',
  title: SONG,
  time: '4/4',
  sections: [
    { label: 'Verse 1', bars: bars('C', 'F') },
    { label: 'Pre-chorus', bars: bars(...Array.from({ length: 40 }, (_, i) => (i % 2 ? 'G' : 'F'))) },
  ],
};
const LYRICS = '# Verse 1\n[C]Walking down to Canal [F]Street\n# Pre-chorus\n' + Array.from({ length: 20 }, () => '[F]Hold on [G]tight').join('\n');

export async function openLiveOn(app: App, title: string) {
  await openWithFocusSongs(app);
  await app.page.evaluate(
    ({ k, song, chart, lyrics }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      // The first song of the gig too, so both open on it.
      const gig = db.events.find((e: { title: string }) => e.title === 'Rooftop Session');
      const first = db.setlist_songs.filter((s: { setlist_id: string }) => s.setlist_id === gig?.setlist_id).sort((a: { position: number }, b: { position: number }) => a.position - b.position)[0];
      for (const s of db.songs) if (s.title === song || s.id === first?.song_id) Object.assign(s, { bpm: 120, time_signature: '4/4', chord_chart: chart, lyrics, line_timing: null, backing_track: false });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'chords');
      localStorage.setItem('bw-live-v2', 'on');
    },
    { k: DB, song: SONG, chart: CHART, lyrics: LYRICS },
  );
  await app.page.reload();
  await app.settle();
  await openEvent(app, title);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
}

export const transport = (page: Page) => page.locator('[data-v2-transport]').filter({ visible: true }).last();
export const big = (page: Page) => transport(page).locator('[data-state]');
export const state = (page: Page, name: string) => expect(big(page)).toHaveAttribute('data-state', name, { timeout: 15_000 });

/** A member's phone in the same browser (the demo's live channel is a BroadcastChannel). */
export async function member(app: App, title: string): Promise<Page> {
  await app.page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    for (const m of d.band_members) if (m.user_id === '10000001-0000-4000-8000-000000000001') m.role = 'member';
    localStorage.setItem(k, JSON.stringify(d));
  }, DB);
  const page = await app.page.context().newPage();
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }), closeUrgentPopup);
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Close tour'), exact: true }), (b) => b.click());
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await settle(page);
  const other = {
    ...app,
    page,
    settle: () => settle(page),
    // The app's own `tab` presses the leader's page.
    tab: async (name: TabName) => {
      await pressItself(page.getByRole('button', { name: app.t(name), exact: true }).first());
      await tabScreenUp(page, app.t, name);
      await settle(page);
    },
    button: (s: string, o: { exact?: boolean } = {}) => page.getByRole('button', { name: app.t(s), exact: o.exact ?? false }).filter({ visible: true }),
  } as unknown as App;
  await openEvent(other, title);
  await other.button('Open Live', { exact: true }).first().click();
  await settle(page);
  return page;
}
