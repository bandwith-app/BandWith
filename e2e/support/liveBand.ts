import type { Page } from '@playwright/test';
import { expect, closeUrgentPopup, type App } from '../fixtures';
import { openEvent, intoLive } from './flows';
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

export async function openLiveOn(app: App, title: string, own: { sections?: { label: string; bars: number }[]; view?: 'chords' | 'chart'; bpm?: number; chart?: object; lyrics?: string } = {}) {
  const chart = own.chart ?? (own.sections ? { ...CHART, sections: own.sections.map((s) => ({ label: s.label, bars: bars(...Array.from({ length: s.bars }, () => 'C')) })) } : CHART);
  const lyrics = own.lyrics ?? (own.sections ? own.sections.map((s) => `# ${s.label}\n[C]Walking down to Canal Street`).join('\n') : LYRICS);
  await openWithFocusSongs(app);
  await app.page.evaluate(
    ({ k, song, chart, lyrics, view, bpm }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      // The first song of the gig too, so both open on it.
      const gig = db.events.find((e: { title: string }) => e.title === 'Rooftop Session');
      const first = db.setlist_songs.filter((s: { setlist_id: string }) => s.setlist_id === gig?.setlist_id).sort((a: { position: number }, b: { position: number }) => a.position - b.position)[0];
      for (const s of db.songs) if (s.title === song || s.id === first?.song_id) Object.assign(s, { bpm, time_signature: '4/4', chord_chart: chart, lyrics, line_timing: null, backing_track: false });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', view);
    },
    { k: DB, song: SONG, chart, lyrics, view: own.view ?? 'chords', bpm: own.bpm ?? 120 },
  );
  await app.page.reload();
  await app.settle();
  await openEvent(app, title);
  await intoLive(app);
  await app.settle();
}

export const transport = (page: Page) => page.locator('[data-v2-transport]').filter({ visible: true }).last();
export const big = (page: Page) => transport(page).locator('[data-state]');
export const state = (page: Page, name: string) => expect(big(page)).toHaveAttribute('data-state', name, { timeout: 15_000 });

/** Another phone in the same browser (the demo's live channel is a BroadcastChannel): a member's, or a second admin's. */
export async function member(app: App, title: string, role: 'member' | 'admin' = 'member'): Promise<Page> {
  if (role === 'member') await app.page.evaluate((k) => {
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
  await intoLive(other);
  await settle(page);
  return page;
}

// ── A line held ──
export const note = (app: App, page: Page) => page.getByRole('dialog', { name: app.t('Note on this line') });
export const ask = (page: Page) => page.getByRole('alertdialog');

/**
 * Held for a good second, like a finger that waits for an answer; then both windows had time to open.
 * The song scrolls while it plays. A finger keeps the line it touched, the mouse of this test doesn't:
 * when the line slid from under it before the half second a hold takes, it is held again.
 */
export async function hold(app: App, page: Page, line: string) {
  for (let left = 3; ; left--) {
    // Folded like a laptop, the song is on the upright half; a copy of it lies under the split.
    const fold = page.locator('.bw-fold-display');
    const el = ((await fold.count()) ? fold : page).locator(`[data-line="${line}"]`).filter({ visible: true }).first();
    const press = await el.evaluateHandle((node) => {
      const seen = { down: Infinity, gone: Infinity };
      window.addEventListener('pointerdown', () => (seen.down = performance.now()), { once: true, capture: true });
      node.addEventListener('pointerleave', () => (seen.gone = Math.min(seen.gone, performance.now())));
      return seen;
    });
    const box = (await el.boundingBox())!;
    await page.mouse.move(box.x + 12, box.y + box.height - 12);
    await page.mouse.down();
    await page.waitForTimeout(1_000);
    await page.mouse.up();
    await page.waitForTimeout(600);
    const { down, gone } = await press.jsonValue();
    const answered = (await note(app, page).count()) + (await ask(page).count()) > 0;
    if (answered || gone - down > 500 || !left) return;
  }
}
