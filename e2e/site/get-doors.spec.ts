import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * The new visitor's path, on a phone (375×812):
 * - /get/: the three doors come right under the headline and the device
 *   picker, ordered for the device (its own door first: Apple on iPhone and
 *   iPad, Google Play on Android, the web app on a computer; then the web
 *   app), decided before the first paint: no page script needed. Until the
 *   App Store has the app, the Apple door says "Start in Safari".
 * - The analytics banner is compact on a phone and never covers the first door:
 *   there it waits until the visitor scrolls past the first screen.
 * (The beta capacity counter, the waitlist and the "Open/Private beta" wording
 * left the site with the end of the beta: no test for them here.)
 */

const PHONE = { width: 375, height: 812 };
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  // iPadOS Safari and a Mac send the same string.
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
};
type Visitor = {
  ua?: string; touch?: number; viewport?: { width: number; height: number }; consent?: 'denied' | null; noModules?: boolean;
  /** With the page's motion (the default visitor asks for reduced motion: same layout and words, a much lighter page to run). */
  motion?: boolean;
  /** Without WebGL, as where 3D is off: the 3D home draws its pads with no GPU here, seconds per frame. */
  noWebGL?: boolean;
};

/** A visitor's browser: its own user agent, screen and touch points; the network answered here. */
async function visitor(browser: Browser, v: Visitor = {}): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    userAgent: v.ua ?? UA.windows,
    viewport: v.viewport ?? PHONE,
    locale: 'en-US',
    reducedMotion: v.motion ? 'no-preference' : 'reduce',
  });
  await context.addInitScript(([touch, consent]) => {
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => touch, configurable: true });
    try {
      localStorage.setItem('bw-site-lang', 'en');
      if (consent) localStorage.setItem('bw-site-consent', consent);
    } catch { /* storage blocked */ }
  }, [v.touch ?? 0, v.consent === undefined ? 'denied' : v.consent] as const);
  if (v.noWebGL) {
    await context.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return /webgl/i.test(id) ? null : (get as (...a: unknown[]) => unknown).call(this, id, ...rest);
      } as typeof get;
    });
  }
  const page = await context.newPage();
  await page.route(/googletagmanager\.com|google-analytics\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
  // The live store-banner switches (bw_store_banner) never reach a test: off here, on only where a spec turns it on.
  await page.route('**/rest/v1/rpc/bw_store_banner', (r) => r.fulfill({ contentType: 'application/json', body: '{"ios":false,"android":false}' }));
  // Without the page's own scripts: what the HTML and its inline scripts do alone.
  if (v.noModules) await page.route(/\/assets\/[^?]+\.js(\?|$)/, (r) => r.abort());
  return { context, page };
}

const doorIds = (page: Page) => page.locator('[data-doors] > .gdoor').evaluateAll((els) => els.map((e) => e.id));
const doorNumbers = (page: Page) => page.locator('[data-doors] > .gdoor [data-door-no]').evaluateAll((els) => els.map((e) => e.textContent?.trim()));
/** The doors as the eye meets them, top to bottom, then left to right. */
const doorsOnScreen = (page: Page) => page.locator('[data-doors] > .gdoor').evaluateAll((els) =>
  els.map((e) => ({ id: e.id, r: e.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).map((x) => x.id));
const top = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!.y + (await page.evaluate(() => window.scrollY));
/** On a phone the cookie card waits until the visitor scrolls past most of the first screen (ui/consent.ts). */
const scrollPastFirstScreen = (page: Page) => page.evaluate(() => window.scrollTo(0, window.innerHeight));
/** The page's own scripts have run (the language check is one of their steps). */
const ready = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-lang-checked', /.+/);

test.describe('Get page: the doors in the order for the device', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own device'); });

  const cases: [string, Visitor, string[]][] = [
    ['iPhone', { ua: UA.iphone, touch: 5 }, ['ios', 'web', 'android']],
    ['iPad (says it is a Mac, has a touch screen)', { ua: UA.mac, touch: 5, viewport: { width: 1024, height: 1366 } }, ['ios', 'web', 'android']],
    ['Android phone', { ua: UA.android, touch: 5 }, ['android', 'web', 'ios']],
    ['a Mac', { ua: UA.mac, touch: 0, viewport: { width: 1440, height: 900 } }, ['web', 'android', 'ios']],
    ['a Windows laptop with a touch screen', { ua: UA.windows, touch: 10, viewport: { width: 1440, height: 900 } }, ['web', 'android', 'ios']],
  ];
  for (const [name, v, order] of cases) {
    test(`${name}: ${order.join(', ')}`, async ({ browser }) => {
      const { context, page } = await visitor(browser, v);
      await page.goto('/get/');
      await ready(page);
      expect(await doorIds(page)).toEqual(order);
      expect(await doorsOnScreen(page)).toEqual(order);
      expect(await doorNumbers(page)).toEqual(['Door 01', 'Door 02', 'Door 03']);
      await context.close();
    });
  }

  test('the order is set by the page itself, before its scripts load', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, noModules: true });
    await page.goto('/get/', { waitUntil: 'domcontentloaded' });
    expect(await doorIds(page)).toEqual(['ios', 'web', 'android']);
    expect(await doorNumbers(page)).toEqual(['Door 01', 'Door 02', 'Door 03']);
    await expect(page.locator('[data-pick="ios"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-device', 'ios');
    await expect(page.locator('html')).toHaveAttribute('data-phone', '');
    await context.close();
  });

  for (const [lang, word] of [['it', 'Porta'], ['es', 'Puerta']] as const) {
    test(`/${lang}/get/ on Android: numbered in order, in the page’s language`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua: UA.android, touch: 5 });
      await page.goto(`/${lang}/get/`);
      await ready(page);
      expect(await doorIds(page)).toEqual(['android', 'web', 'ios']);
      expect(await doorNumbers(page)).toEqual([`${word} 01`, `${word} 02`, `${word} 03`]);
      await context.close();
    });
  }
});

test.describe('Get page: the Apple door follows the App Store switch', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own device'); });

  test('switch off: "Start in Safari", a sign-up link; the App Store button stays out', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5 });
    await page.goto('/get/');
    await ready(page);
    await expect(page.locator('#ios [data-ios="soon"]')).toBeVisible();
    await expect(page.locator('#ios [data-ios="live"]')).toBeHidden();
    await expect(page.locator('[data-door="ios"]')).toHaveAttribute('href', /^https:\/\/app\.bandwith\.fun\/\?start=signup&src=site-get-ios$/);
    await context.close();
  });

  test('switch on: the App Store button takes its place', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5 });
    await page.route('**/rest/v1/rpc/bw_store_banner', (r) => r.fulfill({ contentType: 'application/json', body: '{"ios":true,"android":false}' }));
    await page.goto('/get/');
    await ready(page);
    await expect(page.locator('#ios [data-ios="live"]')).toBeVisible();
    await expect(page.locator('#ios [data-ios="soon"]')).toBeHidden();
    await expect(page.locator('[data-door="ios-store"]')).toHaveAttribute('href', /^https:\/\/apps\.apple\.com\//);
    expect(await doorIds(page)).toEqual(['ios', 'web', 'android']);
    await context.close();
  });
});

test.describe('Get page on a phone: the action is on the first screen', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own device'); });

  /** The first screen on load: the door's button in full, and no cookie card over it (it waits for a scroll). */
  async function firstScreen(page: Page, door: string) {
    await ready(page);
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.locator('[data-consent-banner]')).toHaveCount(0);
    const btn = (await page.locator(`[data-door="${door}"]`).boundingBox())!;
    expect(btn.y).toBeGreaterThan(0);
    expect(btn.y + btn.height, 'button inside the first screen').toBeLessThanOrEqual(PHONE.height);
    // Past the first screen the card comes in, as on every page.
    await scrollPastFirstScreen(page);
    await expect(page.locator('[data-consent-banner]')).toHaveClass(/is-in/);
  }

  for (const lang of ['', 'it/', 'es/']) {
    test(`/${lang}get/ on an iPhone: the Apple door's button shows without scrolling, no cookie card over it`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, consent: null, motion: true });
      await page.goto(`/${lang}get/`);
      await firstScreen(page, 'ios');
      await context.close();
    });
  }

  test('on Android the Google Play button is the one on the first screen', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.android, touch: 5, consent: null, motion: true });
    await page.goto('/get/');
    await firstScreen(page, 'android');
    await context.close();
  });
});

test.describe('Get page: headline, device picker, then the doors', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own device'); });

  for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
    test(`${viewport.width}px: between the intro and the first door only the device picker`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { viewport });
      await page.goto('/get/');
      await ready(page);
      expect(await top(page, '#get-h')).toBeLessThan(await top(page, '[data-doors]'));
      const lead = (await page.locator('.gethead .lead').boundingBox())!;
      const pick = (await page.locator('[data-door-pick]').boundingBox())!;
      const first = (await page.locator('[data-doors] > .gdoor').first().boundingBox())!;
      expect(pick.y).toBeGreaterThanOrEqual(lead.y + lead.height);
      expect(pick.y + pick.height).toBeLessThanOrEqual(first.y);
      expect(first.y - (lead.y + lead.height)).toBeLessThan(viewport.width < 700 ? 90 : 200);
      await context.close();
    });
  }
});

test.describe('cookie banner on a phone', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own device'); });

  for (const lang of ['', 'it/', 'es/']) {
    test(`/${lang}: compact at 375px, Reject and Accept side by side, the policy link kept`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, consent: null, noWebGL: true });
      await page.goto(`/${lang}`);
      const banner = page.locator('[data-consent-banner]');
      await scrollPastFirstScreen(page);
      await expect(banner).toHaveClass(/is-in/);
      await page.waitForTimeout(700);
      const box = (await banner.boundingBox())!;
      expect(box.height, 'banner height').toBeLessThanOrEqual(120);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
      const a = (await banner.locator('[data-consent="accept"]').boundingBox())!;
      const r = (await banner.locator('[data-consent="reject"]').boundingBox())!;
      expect(Math.round(a.y)).toBe(Math.round(r.y));
      expect(Math.round(a.width)).toBe(Math.round(r.width));
      expect(Math.round(a.height)).toBe(Math.round(r.height));
      expect(a.height).toBeGreaterThanOrEqual(40);
      expect(r.x + r.width).toBeLessThanOrEqual(a.x);
      // It says what is asked, by whom, and where to read more.
      await expect(banner).toContainText('Google Analytics');
      const policy = banner.locator('a');
      await expect(policy).toBeVisible();
      await expect(policy).toHaveAttribute('href', /^https:\/\/app\.bandwith\.fun\/legal\/privacy(-it|-es)?\.html$/);
      // Nothing of it is cut off or pushed out of the card.
      expect(await banner.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await context.close();
    });
  }

  test('a desktop has the same small card, in the corner', async ({ browser }) => {
    const { context, page } = await visitor(browser, { viewport: { width: 1440, height: 900 }, consent: null, noWebGL: true });
    await page.goto('/');
    const banner = page.locator('[data-consent-banner]');
    await scrollPastFirstScreen(page); // 12-11: on a computer too the card waits below the first screen
    await expect(banner).toHaveClass(/is-in/);
    await expect(banner).toContainText('Google Analytics cookies, only if you accept. No ads.');
    const box = (await banner.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(340);
    expect(box.height).toBeLessThanOrEqual(140);
    await context.close();
  });

  test('the phone banner still asks before anything goes to Google, and Accept still turns it on', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, consent: null });
    const google: string[] = [];
    page.on('request', (r) => { if (/googletagmanager\.com|google-analytics\.com/.test(r.url())) google.push(r.url()); });
    await page.goto('/get/');
    const banner = page.locator('[data-consent-banner]');
    await scrollPastFirstScreen(page);
    await expect(banner).toHaveClass(/is-in/);
    await page.waitForTimeout(800);
    expect(google).toEqual([]);
    await expect(page.locator('html')).toHaveAttribute('data-consent', 'pending');
    await banner.locator('[data-consent="accept"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-consent', 'granted');
    await expect.poll(() => google.filter((u) => u.includes('gtag/js?id=G-GCWSEQRZ2E')).length).toBe(1);
    await expect(banner).toBeHidden();
    await context.close();
  });
});

test.describe('on the suite’s own devices', () => {
  test('the phone (WebKit, iPhone) gets the Apple door first, then the web app; the desktop gets the web app', async ({ page }, info) => {
    await page.route(/googletagmanager\.com|google-analytics\.com/, (r) => r.fulfill({ status: 204, body: '' }));
    await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
    await page.goto('/get/');
    await ready(page);
    const phone = info.project.name === 'site-phone';
    expect(await doorIds(page)).toEqual(phone ? ['ios', 'web', 'android'] : ['web', 'android', 'ios']);
    expect(await doorNumbers(page)).toEqual(['Door 01', 'Door 02', 'Door 03']);
    // One button shows in the first door (the Apple door holds two: "Start in Safari" now, the App Store later).
    await expect(page.locator('[data-doors] > .gdoor').first().locator('.gdoor__btn:visible')).toHaveCount(1);
  });
});
