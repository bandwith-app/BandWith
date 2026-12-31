import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';
import { brokenWords } from '../support/largeText';
import { textZoom } from '../support/textZoom';
import { openLiveOn } from '../support/liveBand';

/** The phone's text at its largest: Live's title is whole, and no line under it starts with a separator. */
test.use({ role: 'admin', autoOpen: false });

test('largest text: the title is whole and no line starts with a dot @smoke', async ({ page, app }) => {
  test.slow();
  await textZoom(page, 2);
  await app.open();
  await openLiveOn(app, SEED.gigToday);
  const title = page.locator('[data-v2-strip-title]').filter({ visible: true }).first();
  test.skip((await title.count()) === 0, 'no strip here');
  await expect.poll(() => title.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await brokenWords(title)).toEqual([]);
  const facts = page.locator('[data-v2-strip-facts]').filter({ visible: true }).first();
  const lonely = await facts.evaluate((el) => {
    const left = el.getBoundingClientRect().left;
    const rects: { dot: boolean; r: DOMRect }[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.nodeValue?.trim() || getComputedStyle(n.parentElement!).visibility === 'hidden') continue;
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.right > left + 1) rects.push({ dot: n.nodeValue.trim() === '·', r });
    }
    // A dot seen with no word before it on its line.
    return rects.filter((d) => d.dot && d.r.left >= left - 1 && !rects.some((w) => !w.dot && w.r.right <= d.r.left + 1 && Math.abs(w.r.top - d.r.top) < d.r.height / 2)).length;
  });
  expect(lonely).toBe(0);
});
