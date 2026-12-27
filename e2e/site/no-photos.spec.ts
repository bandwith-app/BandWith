import { expect, test, type Page } from '@playwright/test';

/**
 * No photos on the site (kept by the new site 12-11): what gives a page its
 * rhythm is the brand's own mark in 3D (the pads, canvas#gl) and flat fields.
 * The markup is checked in site/test/no-photos.test.ts; here, what needs a
 * browser: from top to bottom nothing asks the network for a photo (every image
 * is a capture of the app, the brand, an install video's poster, an icon or a store's badge);
 * a feature page's first screen is its words and the pads, never a picture;
 * the Live demo is drawn, not loaded. The headline whole at seven sizes:
 * hero.spec.ts; overflow at every size: every-screen.spec.ts.
 */
const quiet = async (page: Page) => {
  await page.route('**/api/geo', (r) => r.fulfill({ json: { country: null, region: '' } }));
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
  });
};
const SLUGS = ['calendar-gigs', 'quotes-contracts', 'money', 'rehearsals-polls', 'chat', 'songs', 'stage', 'stage-plot-rider', 'people', 'privacy', 'devices'];
/** Where the site's own images live: captures of the app, the brand, the videos' posters, icons, the stores' official badges. */
const OWN = /^\/(shots|brand|videos|icons|badges)\/|^\/(favicon|apple-touch-icon)/;

test.describe('no photos', () => {
  test.beforeEach(async ({ page }) => { await quiet(page); await page.emulateMedia({ reducedMotion: 'reduce' }); });

  for (const url of ['/', '/features/stage/', '/app/']) {
    test(`${url}: no request for a photo, from top to bottom`, async ({ page, baseURL }) => {
      test.slow();
      const asked: string[] = [];
      page.on('request', (r) => {
        const u = new URL(r.url());
        if (u.protocol === 'data:' || u.protocol === 'blob:') return;
        if (/\/photos\//.test(u.pathname)) asked.push(r.url());
        else if (r.resourceType() === 'image' && (u.origin !== new URL(baseURL!).origin || !OWN.test(u.pathname))) asked.push(r.url());
      });
      await page.goto(url);
      await page.evaluate(async () => {
        // A screen at a time: the lazy images start well before they are in view.
        for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
      });
      expect(asked).toEqual([]);
      expect(await page.locator('.photo, img[src*="/photos/"]').count()).toBe(0);
      // The hero is words and the pads: no picture in it.
      await expect(page.locator('main section.hero')).toHaveCount(1);
      await expect(page.locator('main section.hero :is(img, picture, video)')).toHaveCount(0);
    });
  }

  for (const lang of ['', '/it', '/es']) for (const slug of SLUGS) {
    test(`${lang || '/en'}/features/${slug}/: the first screen is the words and the pads, no picture`, async ({ page }, info) => {
      test.skip(!!lang && info.project.name !== 'site-desktop', 'the other languages on the computer only');
      await page.goto(`${lang}/features/${slug}/`);
      const hero = page.locator('main > section.hero.fh');
      await expect(hero).toHaveCount(1);
      await expect(hero.locator('img, picture, video')).toHaveCount(0);
      // The pads: a canvas, decoration only (every word is in the page).
      await expect(hero.locator('canvas#gl')).toHaveAttribute('aria-hidden', 'true');
      await expect(hero.locator('h1 .l')).not.toHaveCount(0);
      await expect(hero.locator('.say p')).toBeVisible();
      expect(await hero.evaluate((h) => getComputedStyle(h).backgroundImage), 'no picture behind the hero').not.toMatch(/url\(/);
    });
  }

  test('stage: the Live demo is drawn, not loaded', async ({ page }) => {
    await page.goto('/features/stage/');
    const demo = page.locator('#try-demo [data-stage-demo]');
    await demo.scrollIntoViewIfNeeded();
    // The picture of the app is only for readers without JavaScript (inside <noscript>).
    await expect(page.locator('#try img')).toHaveCount(0);
    // Leo's phone and the band's three are drawn in the page, with the song on them.
    await expect(demo.locator('.sdp')).toHaveCount(4);
    await expect(demo.locator('[data-sd-leader] .sdp')).not.toBeEmpty();
    await expect(demo.locator('.sd__m figcaption')).toHaveText([/Sara/, /Nico/, /Tom/]);
  });
});
