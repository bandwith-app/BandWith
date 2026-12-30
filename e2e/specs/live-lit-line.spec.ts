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

for (const turned of [false, true]) {
  test(`largest text: the lit line stays whole${turned ? ', the closed Duo on its side' : ''} @smoke`, async ({ app }) => {
    test.skip(turned && test.info().project.name !== 'duo-closed', 'only the closed Duo is turned here');
    test.slow();
    await openLiveOn(app, SEED.gigToday, { bpm: 60, chart, lyrics });
    const { page } = app;
    if (turned) {
      const v = page.viewportSize()!;
      await page.setViewportSize({ width: v.height, height: v.width });
      await app.settle();
    }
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
}
