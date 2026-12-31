import { test, expect } from '../fixtures';
import { largeText } from '../support/largeText';
import { SEED } from '../support/flows';
import { big, openLiveOn } from '../support/liveBand';

/** "Up next" comes into room that was there from the song's start: nothing moves mid-song (the words jumped down). */
test.use({ role: 'admin', autoOpen: false });

for (const view of ['chords', 'chart'] as const) {
  for (const large of [false, true]) {
    test(`Up next moves nothing: ${view}${large ? ', larger text' : ''} @smoke`, async ({ app }) => {
      await openLiveOn(app, SEED.gigToday, { view, sections: [{ label: 'Verse 1', bars: 3 }, { label: 'Chorus', bars: 3 }] });
      const { page } = app;
      if (large) await largeText(app, 1.6);
      // What is under the card's place, wherever the view draws it.
      const y = () =>
        page.evaluate(() => {
          const seen = [...document.querySelectorAll<HTMLElement>('[data-line], [data-bar]')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0);
          if (!seen.length) return null;
          // Where it stands in the song's column: following the line scrolls, and that is no jump.
          let top = seen[0].getBoundingClientRect().top;
          for (let p = seen[0].parentElement; p; p = p.parentElement) top += p.scrollTop;
          return Math.round(top);
        });
      await expect.poll(y).not.toBeNull();
      await big(page).click();
      // Counted in and playing its first section: no card yet.
      await page.waitForTimeout(3_000);
      const before = await y();
      const card = page.locator('[data-up-next]').filter({ visible: true });
      // (The card belongs to the strip: the rail, the top deck and the laptop pose say it elsewhere.)
      if (!(await page.locator('[data-v2-strip]').filter({ visible: true }).count())) test.skip(true, 'no card on this screen');
      await expect(card).toBeVisible({ timeout: 20_000 });
      expect(await y()).toBe(before);
    });
  }
}
