import { test, expect } from '../fixtures';
import { largeText } from '../support/largeText';
import { textZoom } from '../support/textZoom';
import { SEED } from '../support/flows';
import { big, openLiveOn, state } from '../support/liveBand';

/** The line being sung, with its chords, is whole on the screen for as long as it is lit. */
test.use({ role: 'admin', autoOpen: false });

const bar = (c: string) => ({ chords: [c] });
// 60 BPM, 4/4: a bar is 4 s. The first line lasts two bars.
const chart = { v: 1, source: 'ireal', title: 'Lanterns', time: '4/4', sections: [{ label: 'Verse', bars: ['C', 'F'].map(bar) }, { label: 'Chorus', bars: ['G', 'G', 'G', 'G'].map(bar) }] };
const lyrics = '# Verse\n[C]Lanterns in the [F]rain\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow';

test(`largest text: the lit line stays whole @smoke`, async ({ app }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday, { bpm: 60, chart, lyrics });
  const { page } = app;
  await largeText(app, 2);
  // What is wrong with the lit line, if anything: its start above what can be read, or its end under it while it would fit.
  const read = () =>
    page.evaluate(() => {
      const line = [...document.querySelectorAll<HTMLElement>('[data-line]')].find((e) => e.checkVisibility() && (e.hasAttribute('data-follow-now') || e.querySelector('[data-follow-now]')));
      if (!line) return { text: '', wrong: null };
      let box = line.parentElement!;
      while (box.parentElement && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
      const r = line.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const top = Math.max(b.top, 0);
      const bottom = Math.min(b.bottom, window.innerHeight);
      const cut = r.top < top - 2 ? `starts ${Math.round(top - r.top)}px above` : r.bottom > bottom + 2 && r.height <= bottom - top ? `ends ${Math.round(r.bottom - bottom)}px below` : null;
      return { text: line.textContent ?? '', wrong: cut && `${line.textContent}: ${cut}` };
    });
  await big(page).click();
  const cut = new Set<string>();
  let before: string | null = null;
  await expect
    .poll(
      async () => {
        const now = await read();
        // Twice running: a scroll on its way is no cut line.
        if (now.wrong && before === now.wrong) cut.add(now.wrong);
        before = now.wrong;
        return now.text;
      },
      { timeout: 40_000, intervals: [700] },
    )
    .toContain('river');
  expect([...cut]).toEqual([]);
});

for (const size of [1, 2])
  test(`the words stay still as the band comes in, text ${size * 100}% @smoke`, async ({ app }) => {
    test.slow();
    await openLiveOn(app, SEED.gigToday, { bpm: 60, chart, lyrics });
    const { page } = app;
    if (size > 1) await largeText(app, size);
    await big(page).click();
    // The count is on: from here to the second line, where the first one stands, frame by frame.
    await page.waitForTimeout(1500);
    const moved = await page.evaluate(
      () =>
        new Promise<string[]>((done) => {
          const first = [...document.querySelectorAll<HTMLElement>('[data-line]')].find((e) => e.checkVisibility() && !e.hasAttribute('data-chord-row') && e.textContent?.includes('Lanterns'))!;
          const at = first.getBoundingClientRect().top;
          const [out, began] = [new Set<string>(), performance.now()];
          const look = () => {
            const by = Math.round(first.getBoundingClientRect().top - at);
            if (Math.abs(by) > 3 && out.size < 6) out.add(`${by}px after ${Math.round(performance.now() - began)} ms, lit ${first.hasAttribute('data-follow-now')}, ${document.querySelector('[data-follow-strip]')?.textContent ?? 'no row over it'}`);
            if (performance.now() - began < 9000) requestAnimationFrame(look);
            else done([...out]);
          };
          look();
        }),
    );
    expect(moved).toEqual([]);
  });

for (const size of [1, 2])
  test(`the song ends and nothing moves: the bar as tall, the end said once, text ${size * 100}% @smoke`, async ({ app }) => {
    // A phone at the largest text: the bar says it, a line taller, with nothing left to read.
    test.skip(size > 1 && /phone|android|closed/.test(test.info().project.name), 'said in the bar there');
    test.slow();
    // The phone's own size, from the start: the words that only keep the room are as large as the ones on them.
    if (size > 1) await textZoom(app.page, size);
    await openLiveOn(app, SEED.gigToday, { bpm: 200, chart: { ...chart, sections: [...chart.sections, { label: 'Bridge', bars: ['C', 'F'].map(bar) }] }, lyrics: `${lyrics}\n# Bridge\n[C]Home by [F]morning` });
    const { page } = app;
    const at = () =>
      page.evaluate(() => {
        const tall = (what: string) => [...document.querySelectorAll<HTMLElement>(what)].filter((e) => e.checkVisibility()).map((e) => Math.round(e.getBoundingClientRect().height))[0] ?? 0;
        return { bar: tall('[data-v2-transport]'), list: tall('[data-v2-rail] ol'), song: tall('[data-stage-song-body]') };
      });
    await big(page).click();
    await page.waitForTimeout(1500);
    const counting = await at();
    await page.waitForTimeout(3500);
    const playing = await at();
    await state(page, 'play');
    await app.settle();
    const over = await at();
    // (A pixel or two: the letters of a line that changes.)
    for (const k of ['bar', 'list', 'song'] as const) for (const then of [playing, over]) expect(Math.abs(then[k] - counting[k]), `${k}: ${JSON.stringify({ counting, playing, over })}`).toBeLessThanOrEqual(2);
    // The closed Duo on its side has room for "From the top" only.
    if (test.info().project.name !== 'duo-closed-landscape') await expect(page.getByText(app.t('End of the song'), { exact: true }).filter({ visible: true })).toHaveCount(1);
  });

/** The walk of Dec 31: longer words than English's, where the bar and the panel have the least room. */
for (const [lang, size, first] of [['es', 1, 'Verse'], ['es', 2, 'Verse'], ['de', 2, 'Instrumental interlude with guitar solo']] as const)
  test.describe(`${lang}, text ${size * 100}%, ${first}`, () => {
    test.use({ lang });
    test('the whole bar stays on the screen and the song’s place still, to the end @smoke @desktop', async ({ app }) => {
      test.skip(size > 1 && /phone|android|closed/.test(test.info().project.name), 'said in the bar there');
      test.slow();
      if (size > 1) await textZoom(app.page, size);
      const words = (s: string) => s.replace('Verse', first);
      const sections = [{ ...chart.sections[0], label: first }, chart.sections[1], { label: 'Bridge', bars: ['C', 'F'].map(bar) }];
      await openLiveOn(app, SEED.gigToday, { bpm: 200, chart: { ...chart, sections }, lyrics: words(`${lyrics}\n# Bridge\n[C]Home by [F]morning`) });
      const { page } = app;
      const at = () =>
        page.evaluate(() => {
          const seen = (what: string) => [...document.querySelectorAll<HTMLElement>(what)].filter((e) => e.checkVisibility());
          const bar = seen('[data-v2-transport]')[0].getBoundingClientRect();
          const over = seen('[data-v2-transport] button').map((e) => Math.round(e.getBoundingClientRect().right - Math.min(bar.right, window.innerWidth))).filter((x) => x > 1);
          const map = seen('[data-v2-section-map]')[0]?.getBoundingClientRect();
          return { over, map: map ? Math.round(map.top) : 0, inSight: !map || map.bottom <= (map.right > bar.left + 1 && map.left < bar.right - 1 ? bar.top : window.innerHeight) + 1 };
        });
      const before = await at();
      await big(page).click();
      await page.waitForTimeout(1500);
      const counting = await at();
      await page.waitForTimeout(3500);
      const playing = await at();
      await state(page, 'play');
      await app.settle();
      const ended = await at();
      const said = JSON.stringify({ before, counting, playing, ended });
      for (const x of [before, counting, playing, ended]) expect(x.over, `the bar’s buttons: ${said}`).toEqual([]);
      for (const x of [counting, playing, ended]) {
        expect(Math.abs(x.map - counting.map), `the sections: ${said}`).toBeLessThanOrEqual(2);
        expect(x.inSight, `the sections over the bar: ${said}`).toBe(true);
      }
      await page.screenshot({ path: test.info().outputPath('ended.png') });
    });
  });
