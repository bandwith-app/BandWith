import { expect, test, type Page } from '@playwright/test';

/**
 * The heroes at the seven sizes the owner checks (11-30): desktop 1440 and
 * 1280, iPad, iPhone, Duo closed, Duo open as a book and as a laptop.
 * On every page: no horizontal scroll. On a channel page: the hero is the
 * drawn screen (no empty mark cell), nothing in it reads under 10px, and from
 * 900px wide on its side (an open Duo, a tablet) the screen is on the first
 * screen, beside the copy. The markup is in site/test/hero.test.ts.
 */
const SIZES = [
  { name: 'desktop 1440', width: 1440, height: 900 },
  { name: 'desktop 1280', width: 1280, height: 900 },
  { name: 'iPad', width: 820, height: 1180 },
  { name: 'iPhone', width: 390, height: 844 },
  { name: 'Duo closed', width: 466, height: 678 },
  { name: 'Duo book', width: 951, height: 669 },
  { name: 'Duo laptop', width: 951, height: 334 },
];
const SLUGS = ['calendar-gigs', 'quotes-contracts', 'money', 'rehearsals-polls', 'chat', 'songs', 'stage', 'stage-plot-rider', 'people', 'privacy', 'devices'];
const URLS = ['/', ...SLUGS.map((s) => `/features/${s}/`), '/get/', '/faq/'];

const quiet = async (page: Page) => {
  await page.route('**/api/geo', (r) => r.fulfill({ json: { country: 'US', region: 'NY' } }));
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
  });
};

test.describe('heroes at seven sizes', () => {
  // The sizes are set here, so one browser is enough.
  test.skip(({ browserName }) => browserName !== 'chromium', 'sizes set per test');
  test.beforeEach(async ({ page }) => { await quiet(page); await page.emulateMedia({ reducedMotion: 'reduce' }); });

  for (const size of SIZES) {
    test(`${size.name} (${size.width}×${size.height}): no sideways scroll, the drawn hero readable`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: size.width, height: size.height });
      const sideBySide = size.width >= 900 && size.width > size.height;
      for (const url of URLS) {
        await page.goto(url);
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const hero = document.querySelector('section.fhero');
          const out = { overflow: document.documentElement.scrollWidth - window.innerWidth, channel: !!hero, cells: 0, minFont: 99, tiny: '', screenTop: 0, screenLeft: 0, copyRight: 0 };
          if (!hero) return out;
          out.cells = hero.querySelectorAll('.mk__c, .mk__cells, .fhero__mark').length;
          const fh = hero.querySelector('.fh')!;
          const walk = document.createTreeWalker(fh, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const el = walk.currentNode.parentElement!;
            if (!walk.currentNode.textContent!.trim()) continue;
            const fs = parseFloat(getComputedStyle(el).fontSize);
            if (fs < out.minFont) { out.minFont = fs; out.tiny = `${el.className}: ${walk.currentNode.textContent!.trim().slice(0, 24)}`; }
          }
          const s = hero.querySelector('figure.hs')!.getBoundingClientRect();
          out.screenTop = s.top + window.scrollY;
          out.screenLeft = s.left;
          out.copyRight = hero.querySelector('.fhero__copy')!.getBoundingClientRect().right;
          return out;
        });
        expect(m.overflow, `${url}: sideways scroll`).toBeLessThanOrEqual(0);
        if (!m.channel) continue;
        expect(m.cells, `${url}: an empty mark cell`).toBe(0);
        expect(m.minFont, `${url}: smallest text ${m.tiny}`).toBeGreaterThanOrEqual(10);
        if (sideBySide) {
          // Beside the copy, and its top on the first screen.
          expect(m.screenLeft, `${url}: screen beside the copy`).toBeGreaterThanOrEqual(m.copyRight);
          expect(m.screenTop, `${url}: screen on the first screen`).toBeLessThan(size.height);
        }
      }
    });
  }
});
