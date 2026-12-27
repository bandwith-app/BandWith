import { test, expect } from '../fixtures';

/**
 * Dec 27: "DESCADASTRAR?" stood on two lines on a narrow phone, broken in the middle of the word. The title of a page
 * opened from a link keeps its words whole, in the six languages, on the phones people have (src/lib/pageLargeText.ts).
 */
test.describe('The pages opened from a link: whole words in the title', () => {
  test.use({ autoOpen: false });

  test('six languages, 320 to 390 px', async ({ app }) => {
    test.slow();
    const { page } = app;
    const broken = () =>
      page.evaluate(() => {
        const out: string[] = [];
        const range = document.createRange();
        for (const h1 of document.querySelectorAll('h1')) {
          if (!h1.offsetHeight) continue;
          const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode())
            for (const m of n.nodeValue!.matchAll(/[^\s\-–—/·]{2,}/g)) {
              range.setStart(n, m.index!);
              range.setEnd(n, m.index! + m[0].length);
              const lines = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top)));
              if (lines.size > 1) out.push(m[0]);
            }
        }
        return out;
      });
    for (const lang of ['en', 'it', 'es', 'fr', 'de', 'pt']) {
      for (const width of [320, 360, 375, 390]) {
        await page.setViewportSize({ width, height: 720 });
        await page.goto(`/unsubscribe.html?l=${lang}`);
        for (const part of ['ask', 'done', 'invalid']) {
          await page.evaluate((show) => {
            for (const id of ['ask', 'done', 'invalid']) document.getElementById(id)!.toggleAttribute('hidden', id !== show);
          }, part);
          await expect(page.locator(`#${part} h1`)).toBeVisible();
          await expect.poll(broken, { message: `unsubscribe, ${part}, ${lang}, ${width} px` }).toEqual([]);
        }
      }
      // Without its code each of the others says the link doesn't work: the longest words they have.
      for (const name of ['quote', 'contract', 'rider', 'deputy']) {
        await page.setViewportSize({ width: 320, height: 720 });
        await page.goto(`/${name}.html?l=${lang}`);
        await expect(page.locator('h1').first()).toBeVisible();
        await expect.poll(broken, { message: `${name}, ${lang}` }).toEqual([]);
      }
    }
  });
});
