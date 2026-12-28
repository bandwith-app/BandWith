import type { Page } from '@playwright/test';
import { test, expect, closeUrgentPopup, type App } from '../fixtures';
import { liveOptions, openEvent, SEED, intoLive } from '../support/flows';
import { liveTransport, WEEKLY } from '../support/live';
import { pressItself, tabScreenUp, type TabName } from '../support/tabs';
import { settle } from '../support/settle';

/**
 * Live's count-in is in the bar at the bottom: 1 2 3 4 in the main button's place (at the edge of
 * "Following" for the others), nothing over the song, nothing moved and nothing on the one. The song's
 * first line is lit from the first count, on the leader's phone and on every follower's.
 */

const DB = 'bw-demo-db-v7';
const LYRICS = [
  '# Verse 1',
  '[C]Walking down to Canal [F]Street',
  '[G]The train is running [C]late',
  '[C]Lights across the [F]river',
  '[G]Somebody holds the [C]gate',
  '# Chorus',
  '[F]Hold on [G]tight',
  '[F]Hold on, the [C]night',
  '[F]Nobody leaves [G]early',
  '[F]Turn it up and let it [C]ride',
  '# Verse 2',
  '[C]Taxi horns and summer [F]heat',
  '[G]Night is almost [C]gone',
  '[C]Singing on the [F]train',
  '[G]Calling someone [C]home',
].join('\n');
const FIRST = 'Walking down to Canal';

/** Superstition with words and a slow tempo, or with nothing to read. */
async function seed(app: App, { v2, words = true, bpm = 60, song = {} }: { v2: boolean; words?: boolean; bpm?: number; song?: Record<string, unknown> }) {
  await app.page.evaluate(
    ({ k, v2, lyrics, bpm, song }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, { bpm, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0, chord_chart: null, lyrics, line_timing: null, backing_track: false, chart_url: null, ...song });
      const gig = db.events.find((x: { title: string }) => x.title === 'Rooftop Session');
      if (gig) Object.assign(gig, { venue_name: 'Brooklyn Bowl', venue_address: '61 Wythe Ave', venue_city: 'Brooklyn, NY' });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'chords');
      localStorage.setItem('bw-live-v2', v2 ? 'on' : 'off');
    },
    { k: DB, v2, lyrics: words ? LYRICS : null, bpm, song },
  );
  await app.open();
}

async function openLive(app: App, kind: 'gig' | 'rehearsal') {
  await openEvent(app, kind === 'gig' ? SEED.gigToday : WEEKLY);
  await intoLive(app);
  await app.settle();
}

/** A second phone of the band in the same browser (the demo's live channel is a BroadcastChannel), as a member. */
async function memberPhone(app: App): Promise<App> {
  await app.page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    for (const m of d.band_members || []) if (m.user_id === '10000001-0000-4000-8000-000000000001') m.role = 'member';
    localStorage.setItem(k, JSON.stringify(d));
  }, DB);
  const page = await app.page.context().newPage();
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Dismiss alert'), exact: true }), closeUrgentPopup);
  await page.addLocatorHandler(page.getByRole('button', { name: app.t('Close tour'), exact: true }), (b) => b.click());
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await settle(page);
  return {
    ...app,
    page,
    settle: () => settle(page),
    tab: async (name: TabName) => {
      await pressItself(page.getByRole('button', { name: app.t(name), exact: true }).first());
      await tabScreenUp(page, app.t, name);
      await settle(page);
    },
    button: (source: string, opts: { exact?: boolean } = {}) =>
      page.getByRole('button', { name: app.t(source), exact: opts.exact ?? false }).filter({ visible: true }),
  } as unknown as App;
}

const PLAY = 'Play: count in the band, then the song starts';
const number = (page: Page) => liveTransport(page).getByTestId('countin-number');
const firstLine = (page: Page) => page.locator('[data-line]').filter({ hasText: FIRST, visible: true }).last();
const firstTop = async (page: Page) => (await firstLine(page).boundingBox())!.y;

/** Every number seen, in order, until nothing counts. */
const numbers = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        const seen: string[] = [];
        const t0 = performance.now();
        const frame = () => {
          const n = document.querySelector('[data-v2-transport] [data-testid="countin-number"]')?.textContent ?? '';
          if (n && seen[seen.length - 1] !== n) seen.push(n);
          if ((seen.length && !n) || performance.now() - t0 > 15_000) return done(seen);
          requestAnimationFrame(frame);
        };
        frame();
      }),
  );

test.describe('The count, in the bar', () => {
  test.use({ autoOpen: false });

  for (const kind of ['gig', 'rehearsal'] as const) {
    test(`@smoke ${kind}: 1 2 3 4 on the leader's phone and a member's; nothing over the song, nothing moves`, async ({ app }) => {
      test.slow();
      await app.open();
      await seed(app, { v2: true });
      await openLive(app, kind);
      const other = await memberPhone(app);
      await openLive(other, kind);
      const phones = [app, other];
      await expect(firstLine(app.page)).toBeVisible();
      await expect(firstLine(other.page)).toBeVisible();
      const before = await Promise.all(phones.map((a) => firstTop(a.page)));
      const seen = phones.map((a) => numbers(a.page));
      await liveTransport(app.page).getByRole('button', { name: app.t(PLAY), exact: true }).click();
      for (const a of phones) {
        await expect(number(a.page)).toHaveText(/^\d$/, { timeout: 8_000 });
        await expect(a.page.locator('.bw-countin')).toHaveCount(0);
        await expect(a.page.locator('[data-count-first], [data-follow-now][data-line]').first()).toContainText(FIRST);
      }
      expect(await Promise.all(phones.map((a) => firstTop(a.page)))).toEqual(before);
      for (const s of seen) expect(await s).toEqual(['1', '2', '3', '4']);
      expect(await Promise.all(phones.map((a) => firstTop(a.page)))).toEqual(before);
      await other.page.close();
    });
  }

  test('@smoke somebody in the band counts: Play starts the song at once', async ({ app }) => {
    await app.open();
    await seed(app, { v2: true });
    await openLive(app, 'gig');
    await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    await app.page.getByRole('dialog', { name: app.t('Options') }).last().getByRole('button', { name: app.t('Count-in'), exact: true }).click();
    const options = app.page.getByRole('dialog', { name: app.t('Count-in'), exact: true }).filter({ visible: true }).last();
    await options.getByRole('button', { name: app.t('Someone in the band'), exact: true }).click();
    await app.check('who counts in');
    await options.getByRole('button', { name: app.t('Close'), exact: true }).click();
    await liveTransport(app.page).getByRole('button', { name: app.t('Play: the song starts at once'), exact: true }).click();
    await expect(liveTransport(app.page).locator('[data-state="going"]')).toContainText(app.t('Playing'));
    await expect(number(app.page)).toHaveCount(0);
  });

  test('@smoke somebody in the band counts: pressed on the one, the song runs at once on both phones, with no numbers', async ({ app }) => {
    test.slow();
    await app.open();
    await seed(app, { v2: true });
    await app.page.evaluate((k) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      for (const b of db.bands) b.count_in_by = 'band';
      localStorage.setItem(k, JSON.stringify(db));
    }, DB);
    await app.open();
    await openLive(app, 'gig');
    const other = await memberPhone(app);
    await openLive(other, 'gig');
    const phones = [app, other];
    for (const a of phones) {
      await expect(firstLine(a.page)).toBeVisible();
      await expect(a.page.locator('[data-follow-now]')).toHaveCount(0);
    }
    await expect(liveTransport(app.page)).toContainText(app.t('Press on the one'));

    // On each phone's own clock (one computer, one time): when the first line lit, and whether a number ever showed.
    const watch = (page: Page) =>
      page.evaluate(
        (first) =>
          new Promise<{ lit: number; line: string; counted: boolean }>((done) => {
            const t0 = Date.now();
            let lit = 0;
            let line = '';
            let counted = false;
            const frame = () => {
              if (document.querySelector('[data-testid="countin-number"], [data-count-title], .bw-countin')) counted = true;
              const now = document.querySelector('[data-follow-now]');
              if (now && !lit) {
                lit = Date.now();
                line = (now.closest('[data-line]') ?? now).textContent?.includes(first) ? first : now.textContent ?? '';
              }
              if ((lit && Date.now() - lit > 1_000) || Date.now() - t0 > 15_000) return done({ lit, line, counted });
              requestAnimationFrame(frame);
            };
            frame();
          }),
        FIRST,
      );
    const seen = phones.map((a) => watch(a.page));
    await app.page.evaluate(() => {
      const w = window as unknown as { pressedAt: number };
      w.pressedAt = 0;
      window.addEventListener('pointerdown', () => (w.pressedAt ||= Date.now()), { capture: true });
    });
    await liveTransport(app.page).getByRole('button', { name: app.t('Play: the song starts at once'), exact: true }).click();
    const both = await Promise.all(seen);
    const pressedAt = await app.page.evaluate(() => (window as unknown as { pressedAt: number }).pressedAt);
    for (const [who, s] of [['the leader', both[0]], ['the member', both[1]]] as const) {
      expect(s.line, `${who}: the first line is lit`).toBe(FIRST);
      expect(s.counted, `${who}: no number, ever`).toBe(false);
      // A count here is 4 s (60 BPM), and the page may be slow to draw: well inside the first bar.
      expect(s.lit - pressedAt, `${who}: lit at once`).toBeLessThan(1_500);
    }
    await expect(liveTransport(app.page).locator('[data-state="going"]')).toContainText(app.t('Playing'));
    await other.page.close();
  });
});
