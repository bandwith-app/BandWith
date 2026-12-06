import { expect, test, type Page } from '@playwright/test';

/**
 * Home hero and "Eleven channels" (owner, 12-05: Hero A, Channels A): nothing
 * sits on top of anything, at the seven sizes the owner checks. The hero's
 * notification, screen, label and tabs are four separate boxes; the
 * equalizer stays under the last link; the channel screen is a whole phone
 * screen (taller than wide) and never covers the index or the words.
 * Markup: site/test/home-layout.test.ts.
 */
const SIZES = [
  { name: 'desktop 1440', width: 1440, height: 900 },
  { name: 'desktop 1280', width: 1280, height: 800 },
  { name: 'iPad', width: 820, height: 1180 },
  { name: 'iPhone', width: 390, height: 844 },
  { name: 'Duo closed', width: 466, height: 678 },
  { name: 'Duo book', width: 951, height: 669 },
  { name: 'Duo laptop', width: 951, height: 334 },
];

const quiet = async (page: Page) => {
  await page.route('**/api/geo', (r) => r.fulfill({ json: { country: 'US', region: 'NY' } }));
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
  });
};

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };
const overlap = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

test.describe('home: nothing on top of anything', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'sizes set per test');
  test.beforeEach(async ({ page }) => { await quiet(page); await page.emulateMedia({ reducedMotion: 'reduce' }); });

  for (const size of SIZES) for (const url of ['/', '/it/', '/es/']) {
    test(`${url} ${size.name} (${size.width}×${size.height})`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      // The doors are measured by the page's script (on /it/ and /es/ it runs after the dictionary loads).
      await page.locator('.hero__cta[data-doors="measured"]').waitFor({ state: 'attached' });
      const r = await page.evaluate(() => {
        const box = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: b.top + scrollY, bottom: b.bottom + scrollY, left: b.left, right: b.right, width: b.width, height: b.height };
        };
        const tabs = [...document.querySelectorAll('.rx__tab')].map((t) => t.getBoundingClientRect()).map((b) => ({ top: b.top + scrollY, bottom: b.bottom + scrollY, left: b.left, right: b.right, width: b.width, height: b.height }));
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          where: box('.hero__where'), toast: box('[data-toasts] > .toast'), crop: box('[data-hero-crop]'), picks: box('.hero__picks'),
          links: box('.hero__links'), eq: box('[data-hero-eq]'), copy: box('.hero__copy'), go: box('.hero__go[data-web-cta]'), fine: box('.hero__fine'), apps: box('.hero__apps'),
          rxCrop: box('[data-rx-crop]'), rxCopy: box('[data-rx-copy]'), rxIdx: box('.rx__idx'), tabs,
        };
      });
      expect(r.overflow, 'sideways scroll').toBeLessThanOrEqual(0);
      for (const k of ['where', 'toast', 'crop', 'picks', 'links', 'eq', 'rxCrop', 'rxCopy', 'rxIdx'] as const) expect(r[k], k).not.toBeNull();
      const [where, toast, crop, picks, links, eq] = [r.where!, r.toast!, r.crop!, r.picks!, r.links!, r.eq!];
      // The device, top to bottom, four boxes that never touch.
      expect(overlap(toast, crop), 'notification over the screen').toBe(false);
      expect(overlap(where, crop) || overlap(where, toast), 'label over the screen or the notification').toBe(false);
      expect(overlap(picks, crop), 'tabs over the screen').toBe(false);
      expect(where.bottom).toBeLessThanOrEqual(toast.top + 1);
      expect(toast.bottom).toBeLessThanOrEqual(crop.top + 1);
      expect(crop.bottom).toBeLessThanOrEqual(picks.top + 1);
      // The equalizer is the floor: under the last link and under the device.
      expect(eq.top, 'equalizer behind the links').toBeGreaterThanOrEqual(links.bottom - 1);
      expect(eq.top, 'equalizer behind the device').toBeGreaterThanOrEqual(picks.bottom - 1);
      // The small print belongs to the main door: right under it, never under the app door alone.
      const [go, fine, apps] = [r.go!, r.fine!, r.apps!];
      expect(fine.top - go.bottom, 'small print right under the main door').toBeLessThan(28);
      expect(fine.top, 'small print under the main door').toBeGreaterThanOrEqual(go.bottom - 1);
      expect(Math.abs(fine.left - go.left), 'small print lined up with the main door').toBeLessThan(size.width <= 720 ? go.width : 12);
      if (apps.top > go.bottom) expect(apps.top, 'the app door after the small print').toBeGreaterThanOrEqual(fine.bottom - 1);
      // Channels: a whole phone screen, clear of the index and the words.
      const [rc, rt] = [r.rxCrop!, r.rxCopy!];
      expect(rc.height, 'channel screen taller than wide on a computer').toBeGreaterThan(size.width > 1080 ? rc.width : 0);
      expect(overlap(rc, rt), 'screen over the words').toBe(false);
      for (const t of r.tabs.filter((t) => t.width > 0)) expect(overlap(t, rc) || overlap(t, rt), 'a channel over the screen or the words').toBe(false);
      expect(r.tabs).toHaveLength(11);
    });
  }

  test('a channel is picked from the index: the panel follows, keys move up and down', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#rack');
    const tab = (n: number) => page.locator('.rx__tab').nth(n);
    await tab(1).click();
    await expect(tab(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-rx-name]')).toHaveText('Quotes & contracts');
    await page.keyboard.press('ArrowDown');
    await expect(tab(2)).toBeFocused();
    await expect(page.locator('[data-rx-name]')).toHaveText('Fees & payouts');
    await expect(page.locator('[data-rx-page]')).toHaveAttribute('href', '/features/money/');
  });
});
