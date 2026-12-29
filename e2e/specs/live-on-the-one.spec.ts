import { test, expect } from '../fixtures';
import { openEvent, SEED, intoLive } from '../support/flows';
import { liveTransport } from '../support/live';

/**
 * Somebody in the band counts: "Press on the one" is read whole from a stand, on a line of its own over the bar, never
 * a word to a line with the button's edges on it (walk 8, C3: four lines in a 120 px button on a 1024 x 768 tablet).
 */
for (const lang of ['en', 'it', 'es', 'de', 'fr', 'pt'] as const) {
  test.describe(lang, () => {
    test.use({ autoOpen: false, lang });

    // Every device in English and in German, the longest; the other languages on the main phone.
    const everywhere = lang === 'en' || lang === 'de' ? '@smoke @desktop ' : '';
    test(`${everywhere}Press on the one: one line over the bar, Play whole (${lang})`, async ({ app }) => {
      await app.open();
      await app.page.evaluate(() => {
        const k = 'bw-demo-db-v7';
        const db = JSON.parse(localStorage.getItem(k) || '{}');
        for (const b of db.bands) b.count_in_by = 'band';
        const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
        Object.assign(s, { bpm: 100, backing_track: false });
        localStorage.setItem(k, JSON.stringify(db));
        localStorage.setItem('bw-live-v2', 'on');
      });
      await app.open();
      await openEvent(app, SEED.gigToday);
      await intoLive(app);
      await app.settle();
      const bar = liveTransport(app.page);
      await expect(bar.getByText(app.t('Press on the one'), { exact: true })).toBeVisible();
      const got = await bar.getByText(app.t('Press on the one'), { exact: true }).evaluate((el) => {
        const lines = (node: Element) => {
          const r = document.createRange();
          r.selectNodeContents(node);
          return [...r.getClientRects()];
        };
        const button = el.closest('button') ?? document.querySelector('[data-v2-transport] button[data-state="play"]')!;
        const box = button.getBoundingClientRect();
        const hint = lines(el);
        const play = lines(button.querySelector('[data-bar-words] > span')!);
        return {
          inButton: !!el.closest('button'),
          lines: new Set(hint.map((x) => Math.round(x.top))).size,
          px: parseFloat(getComputedStyle(el).fontSize),
          left: Math.min(...hint.map((x) => x.left)),
          right: innerWidth - Math.max(...hint.map((x) => x.right)),
          overButton: box.top - Math.max(...hint.map((x) => x.bottom)),
          playLines: new Set(play.map((x) => Math.round(x.top))).size,
          playMargin: Math.min(Math.min(...play.map((x) => x.left)) - box.left, box.right - Math.max(...play.map((x) => x.right)), Math.min(...play.map((x) => x.top)) - box.top),
          below: innerHeight - box.bottom,
        };
      });
      expect(got.inButton).toBe(false);
      expect(got.lines).toBe(1);
      expect(got.px).toBeGreaterThanOrEqual(14);
      expect(Math.min(got.left, got.right)).toBeGreaterThanOrEqual(0);
      expect(got.overButton).toBeGreaterThanOrEqual(4);
      expect(got.playLines).toBe(1);
      expect(got.playMargin).toBeGreaterThanOrEqual(8);
      expect(got.below).toBeGreaterThanOrEqual(0);
    });
  });
}
