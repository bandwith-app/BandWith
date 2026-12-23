import type { Page } from '@playwright/test';
import { test, expect, closeUrgentPopup, type App } from '../fixtures';
import { openEvent, SEED } from '../support/flows';
import { settle } from '../support/settle';
import { pressItself, tabScreenUp, type TabName } from '../support/tabs';
import { WEEKLY, openWithFocusSongs } from '../support/live';

/**
 * Pause and go on from there, in rehearsals (owner, Dec 22): the leader's
 * Stop is Pause; paused, Resume (from the start of that bar, counted in) and
 * a smaller From the top. Members read "Paused". A gig keeps Stop and Play.
 */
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

async function openLiveOn(app: App, title: string) {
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

const transport = (page: Page) => page.locator('[data-v2-transport]').filter({ visible: true }).last();
const big = (page: Page) => transport(page).locator('[data-state]');
const state = (page: Page, name: string) => expect(big(page)).toHaveAttribute('data-state', name, { timeout: 15_000 });

/** Every button of the transport whole on screen, big enough for a thumb, its words not cut. */
async function fits(page: Page) {
  const bad = await transport(page)
    .locator('button')
    .evaluateAll((all) =>
      all.flatMap((b) => {
        const r = b.getBoundingClientRect();
        const name = b.getAttribute('aria-label') ?? b.textContent ?? '';
        const out: string[] = [];
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < 0 || r.bottom > innerHeight + 0.5) out.push(`${name}: off screen`);
        if (r.height < 43 || r.width < 43) out.push(`${name}: ${Math.round(r.width)}×${Math.round(r.height)}`);
        const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const q of Array.from(range.getClientRects())) if (q.width && (q.left < r.left + 3 || q.right > r.right - 3 || q.top < r.top - 0.5 || q.bottom > r.bottom + 0.5)) out.push(`${name}: "${n.textContent}" spills`);
        }
        for (const el of Array.from(b.querySelectorAll('*'))) if (getComputedStyle(el).overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1 && !el.classList.contains('sr-only')) out.push(`${name}: "${el.textContent}" cut`);
        return out;
      }),
    );
  expect(bad).toEqual([]);
}

/** A member's phone in the same browser (the demo's live channel is a BroadcastChannel). */
async function member(app: App, title: string): Promise<Page> {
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

test.describe('Rehearsal: pause, and resume from there', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('@smoke Pause, Resume from that bar, From the top: whole on every screen', async ({ app }) => {
    test.slow();
    await openLiveOn(app, WEEKLY);
    const { page, t } = app;
    await big(page).click();
    await state(page, 'pause');
    await expect(big(page)).toContainText(t('Pause'));
    await fits(page);
    await app.check('rehearsal, playing');
    // Past the first section: a long name under Resume.
    await expect(page.locator('[data-line="1:0"][data-follow-now]').first()).toBeAttached({ timeout: 15_000 });
    await big(page).click();
    await state(page, 'paused');
    const place = await big(page).innerText();
    expect(place).toMatch(new RegExp(`${t('Resume')}[\\s\\S]*\\d`, 'i'));
    await fits(page);
    await app.check('rehearsal, paused');
    // It stands still.
    await page.waitForTimeout(3_000);
    expect(await big(page).innerText()).toBe(place);

    await big(page).click();
    await state(page, 'pause');
    // The same section, not the top of the song.
    await expect(page.locator('[data-line^="1:"][data-follow-now]').first()).toBeAttached();
    await page.waitForTimeout(700);
    await big(page).click();
    await state(page, 'paused');
    await page.waitForTimeout(700);
    await transport(page).getByRole('button', { name: t('From the top'), exact: true }).click();
    await expect(page.locator('[data-line="0:0"][data-follow-now]').first()).toBeAttached({ timeout: 15_000 });
  });

  test('@smoke a member reads Paused, also when Live is opened while the band is paused', async ({ app }) => {
    test.slow();
    await openLiveOn(app, WEEKLY);
    const { t } = app;
    await big(app.page).click();
    await state(app.page, 'pause');
    await app.page.waitForTimeout(3_000);
    await big(app.page).click();
    await state(app.page, 'paused');
    const lit = async (p: Page) => p.locator('[data-line][data-follow-now]').first().getAttribute('data-line');
    const at = await lit(app.page);
    const page = await member(app, WEEKLY);
    await state(page, 'following');
    await expect(big(page)).toContainText(t('Paused'));
    expect(await lit(page)).toBe(at);
    await expect(transport(page).getByRole('button', { name: t('From the top'), exact: true })).toHaveCount(0);
    await fits(page);
    await big(app.page).click();
    await expect(big(page)).not.toContainText(t('Paused'), { timeout: 5_000 });
    await page.close();
  });

  test('@smoke a gig keeps Stop, and Play from the top', async ({ app }) => {
    test.slow();
    await openLiveOn(app, SEED.gigToday);
    const { page, t } = app;
    await big(page).click();
    await expect(big(page)).toHaveAttribute('data-state', 'stop');
    await page.waitForTimeout(8_000);
    await expect(big(page)).toHaveAttribute('data-state', 'stop');
    await big(page).click();
    await state(page, 'play');
    await expect(transport(page).getByRole('button', { name: t('From the top'), exact: true })).toHaveCount(0);
  });
});
