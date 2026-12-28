import { test, expect } from '../fixtures';
import { DUO_BOOK } from '../support/devices';

/**
 * Walk 2-I, I7: in German and French the bell broke a word in the middle
 * ("PROBENUMF / RAGE", "RÉPÉTITIO / N") where the row is narrow: the date
 * beside the type line did not give way. No word of a row's type line or
 * date is split over two lines, and nothing runs out of the row.
 * The screens are kept in e2e/.results/shots.
 */
const views = [
  { name: 'tablet-1024', use: { viewport: { width: 1024, height: 768 } } },
  { name: 'duo-book', use: { viewport: { width: 951, height: 669 }, duo: { posture: 'book' as const, regions: DUO_BOOK } } },
  { name: 'phone-360', use: { viewport: { width: 360, height: 780 } } },
];

for (const lang of ['de', 'fr'] as const) {
  for (const view of views) {
    test.describe(`${view.name}-${lang}`, () => {
      test.use({ ...view.use, lang });
      // The views are set here: one run, on the phone project only.
      test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone-portrait'));

      test('the bell breaks no word', async ({ app }) => {
        await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
        await expect(app.page.locator('[data-inbox-row]').filter({ visible: true }).first()).toBeVisible();
        await app.settle();
        await app.page.screenshot({ path: `e2e/.results/shots/walk-2I7-bell-${view.name}-${lang}.png` });

        const split = await app.page.evaluate(() => {
          const out: string[] = [];
          for (const row of document.querySelectorAll<HTMLElement>('[data-inbox-row]')) {
            if (!row.offsetParent) continue;
            const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.parentElement?.closest('.bw-label-xs')) continue;
              for (const word of (node.textContent ?? '').matchAll(/[\p{L}\p{N}]+/gu)) {
                const range = document.createRange();
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
                if (lines.size > 1 || range.getBoundingClientRect().right > row.getBoundingClientRect().right) out.push(word[0]);
              }
            }
          }
          return out;
        });
        expect(split).toEqual([]);
      });
    });
  }
}
