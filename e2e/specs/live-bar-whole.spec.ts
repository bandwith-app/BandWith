import { test, expect } from '../fixtures';
import { SEED, openEvent } from '../support/flows';
import { textZoom } from '../support/textZoom';
import { big, openLiveOn, state } from '../support/liveBand';
import { WEEKLY, isLaptop, openLive, openWithFocusSongs, timerBar } from '../support/live';

/**
 * What is read and touched on stage is whole in every language (people walk 10, Dec 31): the next chord ("B♭maj7/D" cut to
 * "B♭m…" is another chord), the words of "From the top", every button of the bar while a rehearsal is paused, and both
 * answers of "End rehearsal?".
 */
const bar = (chord: string) => ({ chords: [chord] });
const chart = {
  v: 1,
  source: 'ireal',
  title: 'Paper Boats',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: ['C#m7b5', 'Bbmaj7/D'].map(bar) },
    { label: 'Chorus', bars: ['F#m7b5', 'Ebmaj9/G'].map(bar) },
  ],
};
const lyrics = '# Verse\n[C#m7b5]Lanterns in the [Bbmaj7/D]rain\n# Chorus\n[F#m7b5]Paper boats go [Ebmaj9/G]by';
const own = { bpm: 200, chart, lyrics };

for (const lang of ['es', 'it', 'fr', 'de'] as const) {
  for (const size of [1, 2]) {
    test.describe(`${lang}, text ${size * 100}%`, () => {
      test.use({ role: 'admin', autoOpen: false, lang });
      const tag = lang === 'es' || lang === 'it' ? ' @smoke @desktop' : ' @smoke';

      test(`a gig: the next chord and "From the top" are whole${tag}`, async ({ app }) => {
        test.slow();
        if (size > 1) await textZoom(app.page, size);
        await openLiveOn(app, SEED.gigToday, own);
        const { page } = app;
        const chords = () =>
          page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('[data-v2-now-next]')].filter((e) => e.checkVisibility()).flatMap((row) => {
              const box = row.getBoundingClientRect();
              return [...row.querySelectorAll<HTMLElement>('[data-v2-next-chord], [aria-label] > p:last-child')].map((e) => {
                const words = document.createRange();
                words.selectNodeContents(e);
                const r = words.getBoundingClientRect();
                return { said: e.textContent, over: Math.round(Math.max(r.right - box.right, e.scrollWidth - e.clientWidth)), size: parseFloat(getComputedStyle(e).fontSize) };
              });
            }),
          );
        await big(page).click();
        await state(page, 'going');
        const seen: Awaited<ReturnType<typeof chords>> = [];
        for (let i = 0; i < 12; i++) {
          seen.push(...(await chords()));
          if (i === 2) await page.screenshot({ path: test.info().outputPath('playing.png') });
          await page.waitForTimeout(400);
        }
        expect(seen.filter((x) => x.over > 1), JSON.stringify(seen)).toEqual([]);
        await state(page, 'play');
        await app.settle();
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-v2-transport] button [data-play-words]')].filter((e) => e.checkVisibility()).map((e) => {
            const words = document.createRange();
            words.selectNodeContents(e);
            const r = words.getBoundingClientRect();
            const b = e.closest('button')!.getBoundingClientRect();
            return { said: e.textContent, out: Math.round(Math.max(b.left + 6 - r.left, r.right - (b.right - 6), b.top - r.top, r.bottom - b.bottom)) };
          }),
        );
        await page.screenshot({ path: test.info().outputPath('ended.png') });
        expect(cut.filter((x) => x.out > 0), JSON.stringify(cut)).toEqual([]);
      });

      test(`a rehearsal, paused: every button of the bar is on the screen${tag}`, async ({ app }) => {
        test.slow();
        if (size > 1) await textZoom(app.page, size);
        await openLiveOn(app, WEEKLY, own);
        const { page } = app;
        await big(page).click();
        await state(page, 'pause');
        await page.waitForTimeout(1200);
        await big(page).click();
        await state(page, 'paused');
        await app.settle();
        const out = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('[data-v2-transport] button')].filter((e) => e.checkVisibility()).map((e) => {
            const r = e.getBoundingClientRect();
            return { said: e.getAttribute('aria-label') ?? e.textContent, out: Math.round(Math.max(r.right - window.innerWidth, -r.left, r.bottom - window.innerHeight, e.scrollWidth - e.clientWidth)) };
          }),
        );
        await page.screenshot({ path: test.info().outputPath('paused.png') });
        expect(out.filter((x) => x.out > 1), JSON.stringify(out)).toEqual([]);
      });

      test(`"End rehearsal?" has both answers on the screen${tag}`, async ({ app }) => {
        test.skip(isLaptop(), 'the flat half has its own');
        if (size > 1) await textZoom(app.page, size);
        await openWithFocusSongs(app, { minutesAgo: 47 });
        await openEvent(app, WEEKLY);
        await openLive(app);
        await timerBar(app).getByRole('button', { name: app.t('End', { context: 'session' }), exact: true }).click();
        for (const name of ['Keep going', 'End now']) {
          const b = (await timerBar(app).getByRole('button', { name: app.t(name), exact: true }).boundingBox())!;
          expect(b.x + b.width, name).toBeLessThanOrEqual(app.page.viewportSize()!.width);
          expect(b.x, name).toBeGreaterThanOrEqual(0);
        }
        await app.page.screenshot({ path: test.info().outputPath('end.png') });
      });
    });
  }
}
