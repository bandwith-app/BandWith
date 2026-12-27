import { expect, test, type Page } from '@playwright/test';

/**
 * The heroes at the seven sizes the owner checks (11-30): desktop 1440 and
 * 1280, iPad, iPhone, Duo closed, Duo open as a book and as a laptop.
 * On every page: no horizontal scroll. On a feature page (new site 12-11: the
 * hero is the headline, the lead and the 3D pads): nothing in it reads under
 * 10px, the headline is whole on screen and on the first screen, and the lead
 * starts on the first screen too. Where the pads go: home-layout.spec.ts.
 * The markup is in site/test/no-photos.test.ts.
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

  for (const size of SIZES) for (const url of URLS) {
    test(`${size.name} (${size.width}×${size.height}) ${url}: no sideways scroll, the feature hero readable and whole`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      // The headline is fitted to its place by the page's script (look3d/kit.ts fitHead) once the fonts are in: give it the time.
      await page.waitForFunction(() => [...document.querySelectorAll('main > section.hero.fh h1 .l b')].every((b) => {
        const r = document.createRange();
        r.selectNodeContents(b);
        return r.getBoundingClientRect().right <= window.innerWidth + 0.5;
      }), null, { timeout: 15_000 }).catch(() => { /* measured below */ });
      const m = await page.evaluate(() => {
        const hero = document.querySelector('main > section.hero.fh');
        const out = { overflow: document.documentElement.scrollWidth - window.innerWidth, feature: !!hero, minFont: 99, tiny: '', left: 0, right: 0, top: 0, sayTop: 0 };
        if (!hero) return out;
        const walk = document.createTreeWalker(hero, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const el = walk.currentNode.parentElement!;
          if (!walk.currentNode.textContent!.trim() || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < out.minFont) { out.minFont = fs; out.tiny = `${el.className}: ${walk.currentNode.textContent!.trim().slice(0, 24)}`; }
        }
        const lines = [...hero.querySelectorAll('h1 .l b')].map((b) => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect(); });
        out.left = Math.min(...lines.map((r) => r.left));
        out.right = Math.max(...lines.map((r) => r.right));
        out.top = Math.min(...lines.map((r) => r.top)) + window.scrollY;
        out.sayTop = hero.querySelector('.say p')!.getBoundingClientRect().top + window.scrollY;
        return out;
      });
      expect(m.overflow, `${url}: sideways scroll`).toBeLessThanOrEqual(0);
      if (!m.feature) return;
      expect(m.minFont, `${url}: smallest text ${m.tiny}`).toBeGreaterThanOrEqual(10);
      expect(m.left, `${url}: headline cut on the left`).toBeGreaterThanOrEqual(-0.5);
      expect(m.right, `${url}: headline wider than the screen`).toBeLessThanOrEqual(size.width + 0.5);
      expect(m.top, `${url}: headline on the first screen`).toBeLessThan(size.height);
      expect(m.sayTop, `${url}: the lead starts on the first screen`).toBeLessThan(size.height);
    });
  }
});

// The store's bar pushes the page down: the pads go down with it, they don't lose its height (Dec 27: 14 px were left on a phone in its browser).
test.describe('the pads under the store’s bar', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
  for (const url of ['/', '/features/songs/']) {
    test(`${url}: they fill the room between the header and the headline`, async ({ page }) => {
      await page.goto(url);
      const room = await page.evaluate(() => {
        const nav = document.querySelector('.nav')!.getBoundingClientRect(), h1 = document.querySelector('.hero h1')!.getBoundingClientRect();
        return { bar: document.querySelector('.hero')!.getBoundingClientRect().top, y: nav.bottom, height: h1.top - nav.bottom };
      });
      expect(room.bar, 'the bar is there').toBeGreaterThan(40);
      // The rows of that strip with something light in them: the pads are the only thing there.
      const filled = async () => {
        const png = (await page.screenshot({ clip: { x: 0, y: room.y, width: 390, height: room.height } })).toString('base64');
        return page.evaluate(async (b64) => {
          const image = new Image(); image.src = `data:image/png;base64,${b64}`; await image.decode();
          const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), x = c.getContext('2d')!;
          x.drawImage(image, 0, 0);
          const px = x.getImageData(0, 0, c.width, c.height).data; let first = c.height, last = 0;
          for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) if (px[(y * c.width + i) * 4 + 1] > 60) { first = Math.min(first, y); last = y; }
          return (last - first) / c.height;
        }, png);
      };
      await expect.poll(filled, { timeout: 30_000, intervals: [1500] }).toBeGreaterThan(0.6);
    });
  }
});
