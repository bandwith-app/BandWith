import { expect, test, type Page } from '@playwright/test';

/**
 * Home (new site 12-11): the 3D pads (canvas#gl) never sit on top of the words,
 * at the seven sizes the owner checks.
 * - Hero "Band with a plan": the headline (with every word of the rotating
 *   line), the sentence, the buttons and the word picker stay clear of the pads.
 * - "Tap a pad. See what it does." (#all): the pads stay in their box, clear of
 *   the heading, the tool's words and the device.
 * How "under the pads" is measured: the page's words are hidden, what is left
 * on screen is the canvas alone, and no lit pixel of it may fall inside a box
 * where a word was. Then, in #all: picking a pad shows that tool's heading,
 * link and screen; Phone / Tablet / Computer changes the device.
 * Overflow and DOM overlap at 15 sizes: every-screen.spec.ts.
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

type Rect = { name: string; left: number; top: number; right: number; bottom: number };
type Bw = { __bw?: { stage: unknown } };

/** The home's script has run to the end (look3d/main.ts sets window.__bw last). */
const started = (page: Page) => page.waitForFunction(() => (window as unknown as Bw).__bw);

/**
 * Let the pads come to rest where the page has them, then stop drawing: the
 * canvas keeps its last frame. A headless browser draws WebGL in software, and
 * while it draws, every step of a test waits for it.
 */
const settle = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  const s = (window as unknown as { __bw: { stage: { live: boolean; T: number; ready?: boolean } | null } }).__bw.stage;
  if (!s) return done();
  s.live = true;
  let last = NaN, same = 0, n = 0;
  const tick = () => {
    s.live = true; // on a machine with no graphics card the stage draws a few times a second: asking again draws now
    same = Math.abs(s.T - last) < 1e-3 ? same + 1 : 0;
    last = s.T;
    // the pads come on the page once their first frame is drawn (stage.ts warmUp: seconds with no graphics card)
    if ((same >= 3 && n > 4 && s.ready !== false) || n > 900) { s.live = false; done(); } else { n++; requestAnimationFrame(tick); }
  };
  requestAnimationFrame(tick);
}));

/**
 * The canvas alone, read back as pixels: the words hidden, two frames drawn, a
 * screenshot decoded in the page. For each box: how many lit pixels (a pad) fall in it.
 */
async function padPixelsIn(page: Page, rects: Rect[]) {
  const style = await page.addStyleTag({ content: 'main, .nav, header, footer, .skip { visibility: hidden !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const png = await page.screenshot({ scale: 'css', timeout: 20_000 });
  await style.evaluate((s) => (s as Element).remove());
  return page.evaluate(async ({ b64, rects }) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d')!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, img.width, img.height).data;
    const on = (i: number) => Math.max(d[i], d[i + 1], d[i + 2]) > 40;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (on(i)) lit++;
    return {
      lit,
      hits: rects.map((r) => {
        let n = 0, area = 0;
        const [l, t, e, b] = [r.left + 2, r.top + 2, r.right - 2, r.bottom - 2].map(Math.round);
        for (let y = Math.max(0, t); y < Math.min(img.height, b); y++) for (let xx = Math.max(0, l); xx < Math.min(img.width, e); xx++) {
          area++;
          if (on((y * img.width + xx) * 4)) n++;
        }
        return { name: r.name, n, area };
      }),
    };
  }, { b64: png.toString('base64'), rects });
}

/** The boxes of the inked words (text ranges, not their full-width blocks) and of some elements, on screen. */
const boxes = (page: Page, text: string[], els: string[]) => page.evaluate(({ text, els }) => {
  const out: { name: string; left: number; top: number; right: number; bottom: number }[] = [];
  const add = (name: string, b: DOMRect) => {
    if (b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight) out.push({ name, left: b.left, top: b.top, right: b.right, bottom: b.bottom });
  };
  for (const sel of text) document.querySelectorAll(sel).forEach((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    for (const b of r.getClientRects()) add(`${sel} "${(el.textContent ?? '').trim().slice(0, 24)}"`, b);
  });
  for (const sel of els) document.querySelectorAll(sel).forEach((el) => add(sel, el.getBoundingClientRect()));
  return out;
}, { text, els });

const clear = (hits: { name: string; n: number; area: number }[], where: string) => {
  for (const h of hits) expect(h.n, `${where}: a pad over ${h.name} (${h.n} of ${h.area} px)`).toBeLessThanOrEqual(Math.max(3, h.area * 0.002));
};

test.describe('home: the pads never sit on the words', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'sizes set per test');
  test.beforeEach(async ({ page }) => { await quiet(page); await page.emulateMedia({ reducedMotion: 'reduce' }); });

  for (const size of SIZES) for (const url of ['/', '/it/', '/es/']) {
    test(`${url} ${size.name} (${size.width}×${size.height})`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(url);
      await started(page);
      expect(await page.evaluate(() => !!(window as unknown as Bw).__bw!.stage), 'the 3D pads are drawn (WebGL)').toBe(true);
      await page.evaluate(() => document.fonts.ready);
      await settle(page);

      // Hero: each word of "Band with …" in turn; the boxes of all four count (the pads don't move with the word).
      const picks = page.locator('#pick button');
      await expect(picks).toHaveCount(4);
      const hero: Rect[] = [];
      for (let k = 0; k < 4; k++) {
        await picks.nth(k).click();
        await expect(picks.nth(k)).toHaveAttribute('aria-pressed', 'true');
        await page.evaluate(() => window.scrollTo(0, 0));
        hero.push(...await boxes(page, ['.hero h1 .l b', '.hero .say p b', '.hero .say p span'], ['.hero .cta .btn:not(.cta-full)', '#snd', '#pick button']));
      }
      const top = await padPixelsIn(page, hero);
      expect(top.lit, 'the pads are on the first screen').toBeGreaterThan(500);
      clear(top.hits, 'hero');

      // "Tap a pad": the pads stay in their box, clear of the heading, the words and the device.
      await page.evaluate(() => { const a = document.querySelector('#all')!; window.scrollTo(0, a.getBoundingClientRect().top + window.scrollY); });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await settle(page);
      const kit = await boxes(page, ['#all h2', '#kh', '#kp'], ['#ka', '#kseg', '#kv .dev']);
      const all = await padPixelsIn(page, kit);
      expect(all.lit, 'the pads are drawn in "Tap a pad"').toBeGreaterThan(500);
      clear(all.hits, '"Tap a pad"');
    });
  }
});

test.describe('home: tap a pad, see what it does', () => {
  test.beforeEach(async ({ page }) => { await quiet(page); await page.emulateMedia({ reducedMotion: 'reduce' }); });

  /** Home at "Tap a pad". The 3D pads are drawn in software in a headless browser: every step is slow, the more pixels the slower. */
  const kit = async (page: Page) => {
    test.slow();
    if (test.info().project.name === 'site-desktop') await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto('/');
    await started(page);
    const all = page.locator('#all');
    await all.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await settle(page);
    // With the 3D pads the buttons serve the keyboard and screen readers (the canvas takes the taps); without 3D they are the pads.
    const three = await all.evaluate((el) => el.classList.contains('three'));
    const pick = async (slug: string) => {
      const b = page.locator(`#pads button[data-s="${slug}"]`);
      if (three) { await b.focus(); await page.keyboard.press('Enter'); } else await b.click();
      await expect(b).toHaveAttribute('aria-pressed', 'true');
    };
    const shot = page.locator('#kv img');
    const loaded = () => expect.poll(() => shot.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), { message: 'the screen loads' }).toBe(true);
    return { pick, shot, loaded, kv: page.locator('#kv') };
  };

  test('a pad opens its tool: heading, link and screen; the arrow keys move along', async ({ page }) => {
    const { pick, shot, loaded, kv } = await kit(page);
    await pick('money');
    await expect(page.locator('#pads [aria-pressed="true"]')).toHaveCount(1);
    await expect(page.locator('#kh')).toHaveText('Everyone knows what they’re owed.');
    await expect(page.locator('#ka')).toHaveAttribute('href', '/features/money/');
    await expect(page.locator('#ka')).toContainText('All about money');
    await expect(kv.locator('.dev.dmob')).toHaveCount(1);
    await expect(shot).toHaveAttribute('src', '/shots/money-overview@phone.webp');
    await expect(shot).toHaveAttribute('alt', 'Fees & payouts in the app');
    await loaded();

    // The arrow keys walk the pads, and the panel follows.
    await page.keyboard.press('ArrowRight');
    const on = page.locator('#pads [aria-pressed="true"]');
    await expect(on).toHaveCount(1);
    const next = await on.getAttribute('data-s');
    expect(next).not.toBe('money');
    await expect(on).toBeFocused();
    await expect(page.locator('#ka')).toHaveAttribute('href', `/features/${next}/`);
  });

  test('Phone, Tablet, Computer: the same tool on another device, kept when another pad is picked', async ({ page }) => {
    const { pick, shot, loaded, kv } = await kit(page);
    await pick('quotes-contracts');
    await expect(shot).toHaveAttribute('src', '/shots/quote-client-confirmation@phone.webp');
    const seg = page.locator('#kseg button');
    await expect(seg).toHaveText(['Phone', 'Tablet', 'Computer']);
    await seg.nth(1).click();
    await expect(seg.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(kv).toHaveAttribute('data-size', '1');
    await expect(kv.locator('.dev.dtab')).toHaveCount(1);
    await expect(shot).toHaveAttribute('src', '/shots/quote-client-confirmation@tablet.webp');
    await loaded();
    await seg.nth(2).click();
    await expect(kv).toHaveAttribute('data-size', '2');
    await expect(kv.locator('.dev.dweb')).toContainText('app.bandwith.fun');
    await expect(shot).toHaveAttribute('src', '/shots/quote-client-confirmation@web.webp');
    await loaded();
    await pick('calendar-gigs');
    await expect(shot).toHaveAttribute('src', '/shots/calendar-month@web.webp');
    await seg.nth(0).click();
    await expect(kv).toHaveAttribute('data-size', '0');
    await expect(shot).toHaveAttribute('src', '/shots/calendar-month@phone.webp');
    await expect(page.locator('#kseg [aria-pressed="true"]')).toHaveCount(1);
  });
});
