import { test, expect } from '../fixtures';
import { largeText } from '../support/largeText';
import { SEED } from '../support/flows';
import { big, openLiveOn } from '../support/liveBand';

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
