import { expect, test, type Page } from '@playwright/test';

/**
 * "More" on the feature pages (the new site, 12-11): three featured things,
 * each its words beside the product (a crop of the real screen, a device, or a
 * drawn fragment), then a spec sheet: groups under a label, one line each.
 * site/test/no-photos.test.ts and coverage.test.ts check the content; here,
 * what only a browser can tell: the layout at each width, the screens really
 * load and fill their window, nothing runs off the page, lines at a reading size.
 */
const quiet = async (page: Page) => {
  await page.route('**/api/geo', (r) => r.fulfill({ json: { country: null, region: '' } }));
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
  });
};
const SLUGS = ['calendar-gigs', 'quotes-contracts', 'money', 'rehearsals-polls', 'chat', 'songs', 'stage', 'stage-plot-rider', 'people', 'privacy', 'devices'];

test.describe('feature pages: more', () => {
  test.beforeEach(async ({ page }) => { await quiet(page); });

  test('stage: three featured things, then the spec sheet, laid out for the screen', async ({ page }, info) => {
    await page.goto('/features/stage/');
    const sec = page.locator('section#more');
    await sec.scrollIntoViewIfNeeded();
    const feats = sec.locator('article.feat');
    await expect(feats).toHaveCount(3);
    await expect(feats.nth(0).locator('h3')).toHaveText('The chord to play now');
    await expect(sec.locator('.spec > section > h3')).toHaveText(['Keeping time', 'On your own screen', 'Running the set']);
    await expect(sec.locator('.spec dt')).toHaveCount(10);

    const size = await sec.locator('.spec dd').first().evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
    const [words, shot] = await feats.nth(0).evaluate((a) => [a.querySelector('.fx')!, a.querySelector('.fu')!].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, b: r.bottom }; }));
    if (info.project.name === 'site-desktop') {
      // Words and product side by side; the label beside its lines.
      expect(words.x).toBeLessThan(shot.x);
      expect(words.y).toBeLessThan(shot.b);
      expect(size).toBeGreaterThanOrEqual(16);
      const [label, list] = await sec.locator('.spec > section').first().evaluate((s) => [s.querySelector('h3')!, s.querySelector('dl')!].map((e) => e.getBoundingClientRect().left));
      expect(label).toBeLessThan(list);
    } else {
      // Stacked on a phone, one scan path: the words above the product.
      expect(words.b).toBeLessThanOrEqual(shot.y + 1);
      expect(size).toBeGreaterThanOrEqual(15);
    }
  });

  for (const slug of SLUGS) {
    test(`${slug}: the featured screens load and fill their window, nothing runs off the page`, async ({ page }) => {
      await page.goto(`/features/${slug}/`);
      const sec = page.locator('section#more');
      await sec.scrollIntoViewIfNeeded();
      const feats = sec.locator('article.feat');
      await expect(feats).toHaveCount(3);
      for (let i = 0; i < 3; i++) {
        const ui = feats.nth(i).locator('.fu');
        await ui.scrollIntoViewIfNeeded();
        const img = ui.locator('img').first();
        if (await img.count()) {
          await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { timeout: 10_000 }).toBe(true);
          const crop = ui.locator('.crop');
          if (await crop.count()) {
            // No gap at the sides: the screen covers the width of its window.
            const [box, pic] = await crop.evaluate((el) => [el, el.querySelector('img')!].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right }; }));
            expect(pic.l).toBeLessThanOrEqual(box.l + 1);
            expect(pic.r).toBeGreaterThanOrEqual(box.r - 1);
          }
        } else {
          await expect(ui.locator('[role="img"]')).toHaveCount(1);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('italian: the spec sheet and the featured things speak the page’s language', async ({ page }) => {
    await page.goto('/it/features/stage/');
    const sec = page.locator('section#more');
    await sec.scrollIntoViewIfNeeded();
    await expect(sec.locator('.spec > section > h3').first()).not.toHaveText('Keeping time');
    await expect(sec.locator('article.feat h3').first()).not.toHaveText('The chord to play now');
  });
});
