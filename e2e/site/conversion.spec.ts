import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * The path to sign-up on the v5 site (12-11), in a real browser:
 * - home hero ("Band with a plan", the word changes with the buttons under it):
 *   "Start free" is the one main button on every device, "Play the pads"
 *   beside it, quieter: Google Play on Android, with "or use it in your browser"
 *   under it, the web app's Create account elsewhere, each with the spot it was
 *   clicked in (site-hero; the home's last screen site-footer, the header
 *   site-nav); on Apple's devices the App Store once its switch is on;
 * - /features/stage/#try (QR codes, shared links): the leader's song strip (it opens the setlist) on
 *   the first screen, clear of the header and the consent card;
 * - /get/: the door for the device in your hand first (Google Play on
 *   Android, the App Store on Apple), the web app second, a device picker always on screen;
 * - Facebook's and Instagram's in-app browsers get a bar at the top with the
 *   way out; no other browser ever sees it;
 * - header, hero, consent and language controls take a tap on 44 × 44px;
 * - nothing scrolls sideways from 375 to 1920px;
 * - the rehearsal poll offers the next step once a date is locked in.
 * The rules themselves: site/test/conversion.test.ts, inapp.test.ts, device.test.ts.
 */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  // iPadOS Safari and a Mac send the same string.
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  fbIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/520.0.0;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  fbAndroid: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/520.0.0.0;]',
  igIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0.28.85 (iPhone15,2; iOS 18_5; en_US; en; scale=3.00; 1179x2556; 742412091)',
  igAndroid: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36 Instagram 390.0.0.43.81 Android (35/15; 420dpi; 1080x2424; Google/google; Pixel 9; tokay; tokay; en_US; 742412091)',
};

type Visitor = {
  ua?: string; touch?: number; viewport?: { width: number; height: number };
  consent?: 'denied' | null; lang?: 'en' | 'it' | 'es' | null; noModules?: boolean; motion?: boolean;
};

/** A visitor's browser: its own user agent, screen and touch points; the network answered here. */
async function visitor(browser: Browser, v: Visitor = {}): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    userAgent: v.ua ?? UA.windows,
    viewport: v.viewport ?? PHONE,
    locale: 'en-US',
    reducedMotion: v.motion ? 'no-preference' : 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await context.addInitScript(([touch, consent, lang]) => {
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => touch, configurable: true });
    try {
      if (lang) localStorage.setItem('bw-site-lang', lang);
      if (consent) localStorage.setItem('bw-site-consent', consent);
    } catch { /* storage blocked */ }
  }, [v.touch ?? 0, v.consent === undefined ? 'denied' : v.consent, v.lang === undefined ? 'en' : v.lang] as const);
  const page = await context.newPage();
  await page.route(/googletagmanager\.com|google-analytics\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/geo', (r) => r.fulfill({ contentType: 'application/json', body: '{"country":null}' }));
  // The live store-banner switches (bw_store_banner) never reach a test: off here, on only where a spec turns it on.
  await page.route('**/rest/v1/rpc/bw_store_banner', (r) => r.fulfill({ contentType: 'application/json', body: '{"ios":false,"android":false}' }));
  // Without the page's own scripts: what the HTML and its inline scripts do alone.
  if (v.noModules) await page.route(/\/assets\/[^?]+\.js(\?|$)/, (r) => r.abort());
  return { context, page };
}

/** The page's own scripts ran (core/frame.ts sets the flag once the header, consent and in-app bar are wired). */
const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { __bwReady?: boolean }).__bwReady === true);
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
type Rect = { x: number; y: number; width: number; height: number };
/** The boxes of several elements in one round trip (the 3D home keeps the page busy: one call each is slow). */
const rects = (page: Page, sels: string[]) => page.evaluate((sels) => sels.map((s) => {
  const r = document.querySelector(s)!.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}), sels) as Promise<Rect[]>;
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** On a phone the cookie card waits until the visitor scrolls past most of the first screen (ui/consent.ts): go there and wait for it. */
const askConsent = async (page: Page) => {
  await page.evaluate(() => window.scrollTo(0, Math.max(window.scrollY, window.innerHeight)));
  await expect(page.locator('[data-consent-banner]')).toHaveClass(/is-in/);
};
/** The header floats 14px under the top of the screen when nothing sits above it. */
const NAV_TOP = 16;
const SIGNUP = (spot: string) => `https://app.bandwith.fun/?start=signup&src=${spot}`;
const APP_STORE = 'https://apps.apple.com/app/id6833975020';
const PLAY = (spot: string) => `https://play.google.com/store/apps/details?id=fun.bandwith.app&referrer=${encodeURIComponent(`utm_source=bandwith_web&utm_medium=start_button&utm_content=${spot}`)}`;
/** Where "Start free" leads on this device with the Apple switch off, as these tests keep it (site/src/core/startDoor.ts). */
const START = (v: Visitor, spot: string) => (/Android/.test(v.ua ?? '') ? PLAY(spot) : SIGNUP(spot));

test.beforeEach(({}, info) => { test.skip(info.project.name !== 'site-desktop', 'each test opens its own device'); });

test.describe('home hero: one main door, the one that fits the device', () => {
  const devices: [string, Visitor][] = [
    ['an iPhone', { ua: UA.iphone, touch: 5 }],
    ['an Android phone', { ua: UA.android, touch: 5 }],
    ['an iPad', { ua: UA.mac, touch: 5, viewport: { width: 820, height: 1180 } }],
    ['an Android tablet', { ua: UA.androidTablet, touch: 5, viewport: { width: 820, height: 1180 } }],
    ['a Mac', { ua: UA.mac, viewport: DESKTOP }],
    ['a Windows laptop', { ua: UA.windows, viewport: { width: 1280, height: 800 } }],
  ];
  for (const [name, v] of devices) {
    test(`${name}: "Start free" is the one main button, on the first screen, the pads beside it`, async ({ browser }) => {
      const { context, page } = await visitor(browser, v);
      await page.goto('/');
      await ready(page);
      const hero = page.locator('.hero');
      await expect(hero.locator('h1')).toHaveText(/^Band with\s+a plan$/);
      await expect(hero.locator('#say b')).toHaveText('The free band manager app.');
      // One main button: the store on Android, the web sign-up elsewhere, from the hero.
      const main = hero.locator('.cta .btn.big:visible');
      await expect(main).toHaveCount(1);
      await expect(main).toHaveId('cta');
      await expect(main).toHaveText('Start free');
      await expect(main).toHaveAttribute('href', START(v, 'site-hero'));
      const quiet = hero.locator('.viaweb');
      if (/Android/.test(v.ua!)) {
        await expect(quiet).toBeVisible();
        await expect(quiet).toHaveAttribute('href', SIGNUP('site-hero'));
        expect((await quiet.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      } else await expect(quiet).toBeHidden();
      // The sound of the pads, beside the button and quieter than it; nothing else to press in the hero.
      const snd = hero.locator('#snd');
      await expect(snd).toBeVisible();
      await expect(snd.locator('span')).toHaveText('Play the pads');
      await expect(hero.locator('button')).toHaveCount(1);
      const [b, s] = await rects(page, ['#cta', '#snd']);
      expect(Math.abs(s.y - b.y), 'the pads beside the button').toBeLessThan(2);
      expect(s.x).toBeGreaterThanOrEqual(b.x + b.width);
      expect(b.width).toBeGreaterThan(s.width);
      for (const r of [b, s]) expect(r.height).toBeGreaterThanOrEqual(44);
      // The button on the first screen.
      expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      expect(await noSideScroll(page)).toBe(true);
      await context.close();
    });
  }

  for (const [lang, w] of [
    ['it', { what: 'L’app gratis di gestione band.', go: 'Inizia gratis', pads: 'Suona i pad' }],
    ['es', { what: 'La app gratis de gestión de bandas.', go: 'Empieza gratis', pads: 'Toca los pads' }],
  ] as const) {
    test(`/${lang}/ on a phone: the same hero in ${lang}, its links in the page’s language`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, lang });
      await page.goto(`/${lang}/`);
      await ready(page);
      const hero = page.locator('.hero');
      await expect(hero.locator('#say b')).toHaveText(w.what);
      const main = hero.locator('#cta');
      await expect(main).toHaveText(w.go);
      await expect(main).toHaveAttribute('href', SIGNUP('site-hero'));
      await expect(hero.locator('#snd span')).toHaveText(w.pads);
      // Longer words still fit the phone: nothing cut, nothing wider than the screen.
      const sels = ['#cta', '#snd', '#say'];
      (await rects(page, sels)).forEach((r, i) => {
        expect(r.x, sels[i]).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width, sels[i]).toBeLessThanOrEqual(PHONE.width);
      });
      expect(await noSideScroll(page)).toBe(true);
      await context.close();
    });

    test(`/${lang}/: every word of the home, the 3D scenes’ included, is in ${lang}`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, lang });
      await page.goto(`/${lang}/`);
      await ready(page);
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => [...((window as unknown as { __bwI18nMisses?: Set<string> }).__bwI18nMisses ?? [])])).toEqual([]);
      await context.close();
    });
  }

  test('"Play the pads" keeps its name for screen readers on a phone, where it shows only the bars', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5 });
    await page.goto('/');
    await ready(page);
    await expect(page.locator('#snd')).toBeVisible();
    await expect(page.locator('#snd')).toHaveAccessibleName('Play the pads');
    await context.close();
  });

  test('on a phone the cookie card leaves the first screen to the button, and asks once the visitor scrolls', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, consent: null, viewport: { width: 375, height: 812 } });
    await page.goto('/');
    await ready(page);
    await page.waitForTimeout(1500);
    // Nothing covers "Start free" on the first screen.
    await expect(page.locator('[data-consent-banner]')).toHaveCount(0);
    const [b] = await rects(page, ['#cta']);
    expect(b.y + b.height).toBeLessThanOrEqual(812);
    // Past the first screen the card asks, Reject and Accept a tap each.
    await askConsent(page);
    await expect(page.locator('[data-consent="reject"]')).toBeVisible();
    await expect(page.locator('[data-consent="accept"]')).toBeVisible();
    await context.close();
  });


  test('an iPhone with the Apple app out: "Start free" is the App Store, the browser under it and in the menu', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5 });
    await page.route('**/rest/v1/rpc/bw_store_banner', (r) => r.fulfill({ contentType: 'application/json', body: '{"ios":true,"android":true}' }));
    await page.goto('/');
    await ready(page);
    for (const sel of ['#cta', '.nav > .btn', '#end .btn.big']) await expect(page.locator(sel), sel).toHaveAttribute('href', 'https://apps.apple.com/app/id6833975020');
    await expect(page.locator('.hero .viaweb')).toBeVisible();
    await page.locator('#burger').click();
    await expect(page.locator('#menu .viaweb')).toBeVisible();
    await expect(page.locator('#menu .viaweb')).toHaveAttribute('href', SIGNUP('site-menu'));
    expect(page.url(), 'nobody is sent anywhere without a tap').toMatch(/\/$/);
    await context.close();
  });

  test('every page’s header has "Start free", and so has the home’s last screen', async ({ browser }) => {
    test.slow(); // several pages or browsers in one test
    const { context, page } = await visitor(browser, { viewport: DESKTOP });
    for (const url of ['/', '/get/', '/features/stage/', '/faq/', '/pricing/', '/app/']) {
      await page.goto(url);
      await ready(page);
      const head = page.locator('.nav > .btn:visible');
      await expect(head, url).toHaveCount(1);
      await expect(head, url).toHaveText('Start free');
      await expect(head, url).toHaveAttribute('href', SIGNUP('site-nav'));
    }
    await page.goto('/');
    await ready(page);
    const end = page.locator('#end .btn.big:visible');
    await expect(end).toHaveCount(1);
    await expect(end).toHaveText('Start free');
    await expect(end).toHaveAttribute('href', SIGNUP('site-footer'));
    await context.close();
  });

  /**
   * Arriving at /features/stage/#try (hero, QR, a shared link): the heading sits under the
   * fixed header and the leader's song strip (the new Live's first control) can be tapped on the same screen, above the
   * consent card while it is open. Phones (upright and on their side), the Duo closed and
   * open (book, and the laptop pose's top half, 951×334), iPad both ways, a desktop.
   */
  const LANDINGS: [string, { width: number; height: number }, string][] = [
    ['iPhone SE', { width: 375, height: 667 }, UA.iphone],
    ['iPhone', PHONE, UA.iphone],
    ['Android', { width: 360, height: 740 }, UA.android],
    ['Duo closed', { width: 466, height: 678 }, UA.iphone],
    ['Duo closed, landscape', { width: 678, height: 466 }, UA.iphone],
    ['Duo book', { width: 951, height: 669 }, UA.mac],
    ['Duo book, portrait', { width: 669, height: 951 }, UA.mac],
    // The laptop pose shows the page on the top half only; a phone on its side is as short.
    ['Duo laptop, top half', { width: 951, height: 334 }, UA.android],
    ['iPhone on its side', { width: 844, height: 390 }, UA.iphone],
    ['iPad portrait', { width: 820, height: 1180 }, UA.mac],
    ['iPad landscape', { width: 1180, height: 820 }, UA.mac],
    ['desktop', DESKTOP, UA.windows],
  ];
  const TRY_TOO_LOW = new Set<string>();
  for (const [name, viewport, ua] of LANDINGS) {
    for (const consent of [null, 'denied'] as const) {
      test(`#try on ${name} (${viewport.width}×${viewport.height}), consent card ${consent ? 'closed' : 'open'}`, async ({ browser }) => {
        // Landings that may not fit yet (fixed in 6b0588461: .try:target is compact on short screens; the set is empty).
        test.fixme(TRY_TOO_LOW.has(`${name}|${consent ? 'closed' : 'open'}`), 'the leader’s song strip is not on the first screen at #try');
        const { context, page } = await visitor(browser, { ua, touch: ua === UA.windows ? 0 : 5, viewport, consent });
        await page.goto('/features/stage/#try');
        await ready(page);
        const card = page.locator('[data-consent-banner]');
        if (consent) await expect(card).toHaveCount(0);
        else await expect(card).toBeVisible();
        const song = page.locator('#try-demo .sdp--lead [data-act="list"]').first();
        await expect(song).toBeVisible();
        await expect.poll(async () => {
          const navBottom = (await box(page, '[data-nav]')).y + (await box(page, '[data-nav]')).height;
          const h = await box(page, '#try h2');
          const s = await box(page, '#try-demo .sdp--lead [data-act="list"]');
          // The card is in the song's way only where it shares its columns (phones: the whole foot; wider: the right side).
          const c = consent ? null : await box(page, '[data-consent-banner]');
          const floor = c && s.x < c.x + c.width && c.x < s.x + s.width ? c.y : viewport.height;
          return { heading: h.y >= navBottom - 2, song: s.y + s.height <= floor };
        }).toEqual({ heading: true, song: true });
        await context.close();
      });
    }
  }

  // The "Get the app" banner's room (partials/head.html) is kept before the first paint on a
  // phone. Landing scrolled (#try) with a slow switches answer: the fixed header is never
  // pushed down over the heading, and giving the room back (switch off) moves nothing on screen.
  for (const [device, ua] of [['Android', UA.android], ['an iPhone', UA.iphone]] as const) test(`#try on ${device} with slow store switches: the kept banner room never covers the heading or moves the page`, async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua, touch: 5, viewport: { width: 360, height: 740 }, consent: 'denied' });
    // With no answer for 6 s the <head> gives the room back by itself. Held here: on a busy machine the page alone
    // takes longer to load, and this test is about the answer that comes late.
    await page.addInitScript(() => {
      const later = window.setTimeout.bind(window) as (...a: unknown[]) => number;
      window.setTimeout = ((fn: unknown, ms?: number, ...rest: unknown[]) => (ms === 6000 ? 0 : later(fn, ms, ...rest))) as typeof window.setTimeout;
    });
    let answer: () => void = () => {};
    const answered = new Promise<void>((r) => { answer = r; });
    await page.route('**/rest/v1/rpc/bw_store_banner', async (r) => { await answered; await r.fulfill({ contentType: 'application/json', body: '{"ios":false,"android":false}' }); });
    // Here the answer is what gives the room back. The page's own "no card 6 s on" give-back (partials/head.html)
    // would do it first on a slow runner, before there is anything to measure.
    await context.addInitScript(() => {
      const later = window.setTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => (ms === 6000 ? 0 : later(fn, ms, ...args))) as typeof window.setTimeout;
    });
    await page.goto('/features/stage/#try');
    await ready(page);
    const look = async () => {
      const n = await box(page, '[data-nav]');
      const h = await box(page, '#try h2');
      return { room: await page.evaluate(() => document.documentElement.hasAttribute('data-sbanner-room')), clear: h.y >= n.y + n.height - 2, h2: Math.round(h.y) };
    };
    // The landing settles (fragment scroll, fonts) with the room kept and the heading clear of the header.
    await expect.poll(async () => { const l = await look(); return { room: l.room, clear: l.clear }; }).toEqual({ room: true, clear: true });
    const before = await look();
    answer();
    // Room given back: the heading stays clear and where it was on screen (the scroll followed).
    await expect.poll(async () => { const l = await look(); return { room: l.room, clear: l.clear, still: Math.abs(l.h2 - before.h2) <= 2 }; })
      .toEqual({ room: false, clear: true, still: true });
    await context.close();
  });

  // Phones: the card spans the screen's foot, so the landings above check the
  // leader's first control sits over it. From 641px up it moves to the right,
  // away from the leader's phone, wherever the page is scrolled.
  test('the open consent card never sits on the leader\'s phone on wide screens (Duo book, iPad, desktop)', async ({ browser }) => {
    test.slow(); // several pages or browsers in one test
    for (const [viewport, ua] of [[{ width: 951, height: 669 }, UA.android], [{ width: 678, height: 466 }, UA.android], [{ width: 1180, height: 820 }, UA.mac], [DESKTOP, UA.windows]] as const) {
      const { context, page } = await visitor(browser, { ua, touch: ua === UA.windows ? 0 : 5, viewport, consent: null });
      await page.goto('/features/stage/#try');
      await ready(page);
      const card = page.locator('[data-consent-banner]');
      await expect(card).toBeVisible();
      // Scrolled so the leader's phone ends on the screen: its last control stays clear of the card.
      const lead = page.locator('#try-demo .sdp--lead');
      await lead.evaluate((el) => el.scrollIntoView({ block: 'end' }));
      await page.waitForTimeout(300);
      const c = await box(page, '[data-consent-banner]');
      const l = await box(page, '#try-demo .sdp--lead');
      const overlaps = l.x < c.x + c.width && c.x < l.x + l.width && l.y < c.y + c.height && c.y < l.y + l.height;
      expect(overlaps, `${viewport.width}×${viewport.height}`).toBe(false);
      await context.close();
    }
  });

  test('"What is BandWith?" comes right after the prices, before the Academy, and answers', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5 });
    await page.goto('/');
    await ready(page);
    // Where each section starts on the page (scrolling moves them all alike).
    const [p, w, g] = await rects(page, ['#pricing', '#what', '#guide']);
    expect(p.y).toBeLessThan(w.y);
    expect(w.y).toBeLessThan(g.y);
    const q = page.locator('#what details', { has: page.locator('summary', { hasText: 'Is BandWith free?' }) });
    await q.locator('summary').click();
    await expect(q).toHaveAttribute('open', '');
    await expect(q.locator('p')).toContainText('Free plan costs nothing, doesn’t expire');
    await context.close();
  });
});

test.describe('Get page: the app for the device in your hand first, the choice always on screen', () => {
  const doorIds = (page: Page) => page.locator('[data-doors] > .gdoor').evaluateAll((els) => els.map((e) => e.id));
  const PHONE_LINE = 'Or start right here in the browser, nothing to install. Add the phone app later for automatic downloads and Bluetooth.';
  const OTHER_LINE = 'Plan gigs, rehearsals and setlists in your browser. For Bluetooth sync on stage with no signal, use the phone or tablet app.';
  const FACT = 'Gigs, rehearsals, setlists and Live, online';
  /** Goes away when both stores have it (STORE_HAS_V2 in site/src/content/release.ts). */
  const V2 = 'BandWith 2.0 is already here';

  for (const [name, v, order, btnText, href] of [
    // Each phone installs from its own store.
    ['iPhone', { ua: UA.iphone, touch: 5 }, ['ios', 'web', 'android'], 'Download on the App Store', APP_STORE],
    ['Android phone', { ua: UA.android, touch: 5 }, ['android', 'web', 'ios'], 'Get it on Google Play', null],
  ] as [string, Visitor, string[], string, string | null][]) {
    test(`${name}: ${order.join(', ')}, its button on the first screen`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ...v, consent: null, motion: true, viewport: { width: 375, height: 812 } });
      await page.goto('/get/');
      await ready(page);
      expect(await doorIds(page)).toEqual(order);
      await expect(page.locator('html')).toHaveAttribute('data-phone', '');
      // The device picker names the guess.
      await expect(page.locator(`[data-pick="${order[0]}"]`)).toHaveAttribute('aria-current', 'true');
      const first = page.locator(`#${order[0]}`);
      const btn = first.locator('.gdoor__btn:visible');
      await expect(btn).toHaveCount(1);
      await expect(btn).toHaveText(btnText);
      if (href) await expect(btn).toHaveAttribute('href', href);
      // The button shows without scrolling, and no cookie card covers it (on a phone the card waits for a scroll).
      await page.waitForTimeout(700);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator('[data-consent-banner]')).toHaveCount(0);
      const b = (await btn.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(812);
      // The web door, second, in the words for a phone; the trust line between the first two doors.
      const web = page.locator('#web');
      await expect(web.locator('.gdoor__line:visible')).toHaveText(PHONE_LINE);
      await expect(web.locator('.gdoor__facts li:visible')).toHaveText([FACT, V2, 'The same account when you add the phone app']);
      await expect(web.locator('[data-door="web"]')).toHaveAttribute('href', SIGNUP('site-get-web'));
      const trust = await box(page, '[data-trust]');
      const one = await box(page, `#${order[0]}`);
      const two = await box(page, `#${order[1]}`);
      expect(trust.y).toBeGreaterThanOrEqual(one.y + one.height);
      expect(trust.y + trust.height).toBeLessThanOrEqual(two.y);
      await context.close();
    });
  }

  // 2026-12-27: at 1440×900 the buttons sat at y 1163, and an iPhone SE cut its own.
  test('every button is on a computer’s first screen, the visitor’s own on the smallest phone’s, in the three languages', async ({ browser }) => {
    test.slow(); // several pages or browsers in one test
    for (const lang of ['', 'it/', 'es/']) {
      for (const viewport of [DESKTOP, { width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
        const { context, page } = await visitor(browser, { ua: UA.mac, viewport });
        await page.goto(`/${lang}get/`);
        await ready(page);
        const ends = await page.locator('.gdoor__btn:visible').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().bottom)));
        expect(ends.length).toBe(3);
        expect(Math.max(...ends), `${lang} ${viewport.width}×${viewport.height}`).toBeLessThanOrEqual(viewport.height);
        await context.close();
      }
      for (const ua of [UA.iphone, UA.android]) {
        const { context, page } = await visitor(browser, { ua, touch: 5, viewport: { width: 320, height: 640 } });
        await page.goto(`/${lang}get/`);
        await ready(page);
        const b = await page.locator('.gdoor__btn:visible').first().evaluate((e) => e.getBoundingClientRect().bottom);
        expect(b, `${lang} 320×640`).toBeLessThanOrEqual(640);
        // The header: the pill keeps off the name.
        const gap = await page.evaluate(() => document.querySelector('.nav > .btn')!.getBoundingClientRect().left - document.querySelector('.logo span')!.getBoundingClientRect().right);
        expect(gap, `${lang} header`).toBeGreaterThanOrEqual(8);
        expect(await noSideScroll(page)).toBe(true);
        await context.close();
      }
    }
  });

  test('the phone’s order and words are set by the page itself, before its scripts load', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.android, touch: 5, noModules: true });
    await page.goto('/get/', { waitUntil: 'domcontentloaded' });
    expect(await doorIds(page)).toEqual(['android', 'web', 'ios']);
    await expect(page.locator('#web .gdoor__line:visible')).toHaveText(PHONE_LINE);
    // Without scripts the picker still works: links to each door.
    await expect(page.locator('[data-pick="ios"]')).toHaveAttribute('href', '#ios');
    await context.close();
  });

  for (const [name, v, order] of [
    ['a Mac', { ua: UA.mac, viewport: DESKTOP }, ['web', 'android', 'ios']],
    ['an iPad', { ua: UA.mac, touch: 5, viewport: { width: 820, height: 1180 } }, ['ios', 'web', 'android']],
    ['an Android tablet', { ua: UA.androidTablet, touch: 5, viewport: { width: 820, height: 1180 } }, ['android', 'web', 'ios']],
  ] as [string, Visitor, string[]][]) {
    test(`${name}: ${order.join(', ')}, the web door’s own words, the trust line under the doors`, async ({ browser }) => {
      const { context, page } = await visitor(browser, v);
      await page.goto('/get/');
      await ready(page);
      expect(await doorIds(page)).toEqual(order);
      await expect(page.locator('html')).not.toHaveAttribute('data-phone', '');
      await expect(page.locator('#web .gdoor__line:visible')).toHaveText(OTHER_LINE);
      await expect(page.locator('#web .gdoor__facts li:visible')).toHaveText([FACT, V2, 'No Bluetooth, no automatic download']);
      const trust = await box(page, '[data-trust]');
      for (const id of order) { const d = await box(page, `#${id}`); expect(trust.y, id).toBeGreaterThanOrEqual(d.y + d.height); }
      expect(await noSideScroll(page)).toBe(true);
      await context.close();
    });
  }

  test('a wrong guess: picking another device puts its door first', async ({ browser }) => {
    // A desktop browser, but the visitor wants the iPhone app.
    const { context, page } = await visitor(browser, { ua: UA.windows, viewport: DESKTOP });
    await page.goto('/get/');
    await ready(page);
    expect(await doorIds(page)).toEqual(['web', 'android', 'ios']);
    await expect(page.locator('[data-door-pick]')).toBeVisible();
    await page.locator('[data-pick="ios"]').click();
    expect(await doorIds(page)).toEqual(['ios', 'web', 'android']);
    await expect(page.locator('[data-pick="ios"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('[data-pick="web"]')).not.toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#ios [data-door-no]')).toHaveText('Door 01');
    await page.locator('[data-pick="android"]').click();
    expect(await doorIds(page)).toEqual(['android', 'web', 'ios']);
    await context.close();
  });

  for (const lang of ['it', 'es'] as const) {
    test(`/${lang}/get/ on an iPhone: the iPhone door first, in ${lang}, every word translated`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, lang });
      await page.goto(`/${lang}/get/`);
      await ready(page);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(await doorIds(page)).toEqual(['ios', 'web', 'android']);
      await expect(page.locator('[data-trust]')).not.toBeEmpty();
      await expect(page.locator('#ios [data-door="ios-store"]')).toBeVisible();
      await expect(page.locator('#ios [data-door="ios-store"]')).toHaveAttribute('href', APP_STORE);
      await expect(page.locator('#web [data-door="web"]')).toHaveAttribute('href', SIGNUP('site-get-web'));
      expect(await noSideScroll(page)).toBe(true);
      expect(await page.evaluate(() => [...((window as unknown as { __bwI18nMisses?: Set<string> }).__bwI18nMisses ?? [])])).toEqual([]);
      await context.close();
    });
  }
});

test.describe('Get page: the open consent card leaves the device picker and the first door alone on wide screens', () => {
  for (const [name, viewport, ua] of [['Duo book (951×669)', { width: 951, height: 669 }, UA.android], ['iPad landscape', { width: 1180, height: 820 }, UA.mac], ['desktop', DESKTOP, UA.windows]] as const) {
    test(name, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua, touch: ua === UA.windows ? 0 : 5, viewport, consent: null });
      await page.goto('/get/');
      await ready(page);
      // 12-11: the card now waits below the first screen on every size (it sat on "Start free" on computers too):
      // it comes with the first scroll, and must still leave the picker and the door alone back at the top.
      await page.evaluate(() => scrollTo(0, innerHeight));
      await expect(page.locator('[data-consent-banner]')).toBeVisible();
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(700);
      const c = await box(page, '[data-consent-banner]');
      // Each choice of the picker (its row is as wide as the page), and the first door's button.
      for (const sel of ['[data-pick="ios"]', '[data-pick="android"]', '[data-pick="web"]', '[data-doors] > .gdoor .gdoor__btn:visible']) {
        const r = await box(page, sel);
        const overlaps = r.x < c.x + c.width && c.x < r.x + r.width && r.y < c.y + c.height && c.y < r.y + r.height;
        expect(overlaps, sel).toBe(false);
      }
      await context.close();
    });
  }
});

test.describe('Facebook’s and Instagram’s in-app browsers', () => {
  // Every wording the bar can take is in the page, hidden: the checks read what a visitor sees
  // (innerText; the action is drawn in capitals, so its letters' case is left out of it).
  const BAR = '[data-inapp-bar]';
  /** Two boxes that share no pixel. */
  const apart = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  test('Facebook on Android: the bar above the header, one link that opens this page in Chrome', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.fbAndroid, touch: 5, consent: null, motion: true });
    await page.goto('/get/?utm=x#web');
    await ready(page);
    const bar = page.locator(BAR);
    await expect(bar).toBeVisible();
    // One action only: the one for this phone.
    await expect(bar.locator('.iab__go:visible')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-inapp', 'facebook');
    await expect(bar.locator('.iab__t')).toHaveText('You’re in Facebook’s browser. Open in your browser to sign in or install.', { useInnerText: true });
    const go = bar.locator('[data-iab-chrome]');
    await expect(go).toBeVisible();
    await expect(go).toHaveText('Open in Chrome', { useInnerText: true, ignoreCase: true });
    const origin = new URL(page.url());
    await expect(go).toHaveAttribute('href', `intent://${origin.host}/get/?utm=x#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://${origin.host}/get/?utm=x`)};end`);
    // At the very top, full width; the header sits under it, and it covers no button of the page.
    const b = (await bar.boundingBox())!;
    expect(b.y).toBe(0);
    expect(Math.round(b.width)).toBe(PHONE.width);
    expect(b.height).toBeLessThanOrEqual(96);
    // (the header slides to its place: on a slow machine it is read again until it has arrived)
    await expect.poll(async () => (await box(page, '.nav')).y).toBeGreaterThanOrEqual(b.y + b.height);
    for (const sel of ['.nav > .btn:visible', '#burger', '[data-door="web"]']) expect(apart(b, await box(page, sel)), sel).toBe(true);
    // Its own controls take a tap.
    for (const sel of ['[data-iab-chrome]', '.iab__x']) {
      const r = (await bar.locator(sel).boundingBox())!;
      expect(r.width, sel).toBeGreaterThanOrEqual(44);
      expect(r.height, sel).toBeGreaterThanOrEqual(44);
    }
    // The cookie card still asks (past the first screen), at the other end of the screen.
    await askConsent(page);
    await page.waitForTimeout(700);
    const [b2, card] = await rects(page, [BAR, '[data-consent-banner]']);
    expect(apart(b2, card)).toBe(true);
    expect(await noSideScroll(page)).toBe(true);
    await context.close();
  });

  test('Facebook on iPhone: the words say how, the action copies the link', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.fbIphone, touch: 5 });
    await page.goto('/');
    await ready(page);
    const bar = page.locator(BAR);
    await expect(bar).toBeVisible();
    await expect(bar.locator('.iab__t')).toHaveText('You’re in Facebook’s browser. To sign in or install, tap ··· then Open in browser.', { useInnerText: true });
    const go = bar.locator('[data-iab-copy]');
    await expect(go).toBeVisible();
    await expect(go).toHaveText('Copy link', { useInnerText: true, ignoreCase: true });
    await go.click();
    await expect(go).toHaveText('Link copied', { useInnerText: true, ignoreCase: true });
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    // The hero's button is right there under the header, untouched.
    await expect(page.locator('#cta')).toBeVisible();
    const [b, nav, cta] = await rects(page, [BAR, '.nav', '#cta']);
    expect(nav.y).toBeGreaterThanOrEqual(b.y + b.height);
    expect(apart(b, cta)).toBe(true);
    await context.close();
  });

  for (const [name, ua, action] of [['iPhone', UA.igIphone, 'Copy link'], ['Android', UA.igAndroid, 'Open in Chrome']] as const) {
    test(`Instagram on ${name}: it says Instagram`, async ({ browser }) => {
      const { context, page } = await visitor(browser, { ua, touch: 5 });
      await page.goto('/features/stage/');
      await ready(page);
      await expect(page.locator('html')).toHaveAttribute('data-inapp', 'instagram');
      await expect(page.locator(`${BAR} .iab__t`)).toContainText('You’re in Instagram’s browser.', { useInnerText: true });
      await expect(page.locator(`${BAR} .iab__t`)).not.toContainText('Facebook', { useInnerText: true });
      await expect(page.locator(`${BAR} ${action === 'Copy link' ? '[data-iab-copy]' : '[data-iab-chrome]'}`)).toHaveText(action, { useInnerText: true, ignoreCase: true });
      await context.close();
    });
  }

  for (const [lang, android, iphone, copied] of [
    ['it', ['Sei nel browser di Facebook. Aprilo nel tuo browser per accedere o installare.', 'Apri in Chrome'], ['Sei nel browser di Facebook. Per accedere o installare, tocca ··· e poi Apri nel browser.', 'Copia link'], 'Link copiato'],
    ['es', ['Estás en el navegador de Facebook. Ábrelo en tu navegador para entrar o instalar.', 'Abrir en Chrome'], ['Estás en el navegador de Facebook. Para entrar o instalar, toca ··· y luego Abrir en el navegador.', 'Copiar enlace'], 'Enlace copiado'],
  ] as const) {
    test(`/${lang}/: the bar in ${lang}, on Android and iPhone, slim enough for a phone`, async ({ browser }) => {
      test.slow(); // several pages or browsers in one test
      for (const [ua, [words, action]] of [[UA.fbAndroid, android], [UA.fbIphone, iphone]] as const) {
        const { context, page } = await visitor(browser, { ua, touch: 5, lang, viewport: { width: 375, height: 812 } });
        await page.goto(`/${lang}/get/`);
        await ready(page);
        const bar = page.locator(BAR);
        await expect(bar.locator('.iab__t')).toHaveText(words, { useInnerText: true });
        const go = bar.locator(ua === UA.fbIphone ? '[data-iab-copy]' : '[data-iab-chrome]');
        await expect(go).toHaveText(action, { useInnerText: true, ignoreCase: true });
        if (ua === UA.fbIphone) { await go.click(); await expect(go).toHaveText(copied, { useInnerText: true, ignoreCase: true }); }
        expect(await noSideScroll(page)).toBe(true);
        expect(await page.evaluate(() => [...((window as unknown as { __bwI18nMisses?: Set<string> }).__bwI18nMisses ?? [])])).toEqual([]);
        // Slim enough for a phone, with its one action.
        await expect(bar.locator('.iab__go:visible')).toHaveCount(1);
        expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(84);
        await context.close();
      }
    });
  }

  test('one action at a time: Android shows only "Open in Chrome", iPhone only "Copy link"', async ({ browser }) => {
    test.slow(); // several pages or browsers in one test
    for (const [ua, only] of [[UA.fbAndroid, '[data-iab-chrome]'], [UA.fbIphone, '[data-iab-copy]']] as const) {
      const { context, page } = await visitor(browser, { ua, touch: 5 });
      await page.goto('/get/');
      await ready(page);
      await expect(page.locator(`${BAR} ${only}`)).toBeVisible();
      await expect(page.locator(`${BAR} .iab__go:visible`)).toHaveCount(1);
      await context.close();
    }
  });

  test('it is there before the page’s scripts run, and nothing jumps when they do', async ({ browser }) => {
    test.slow(); // several pages or browsers in one test
    // Without the modules: the HTML and its inline script alone put the bar up and the header under it.
    let v = await visitor(browser, { ua: UA.fbAndroid, touch: 5, noModules: true });
    await v.page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(v.page.locator(BAR)).toBeVisible();
    const bar = (await v.page.locator(BAR).boundingBox())!;
    expect((await box(v.page, '.nav')).y).toBeGreaterThanOrEqual(bar.height);
    expect((await box(v.page, '.hero h1')).y).toBeGreaterThan(bar.height);
    await v.context.close();
    // With them: the page settles without moving by more than a line of the bar.
    v = await visitor(browser, { ua: UA.fbAndroid, touch: 5 });
    await v.page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    await v.page.goto('/');
    await ready(v.page);
    await v.page.waitForTimeout(1200);
    expect(await v.page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.05);
    const h = (await v.page.locator(BAR).boundingBox())!.height;
    expect(await v.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--iab-h'))).toBe(`${Math.round(h)}px`);
    await v.context.close();
  });

  test('closed, it is gone for the visit: the header goes back up, and the next page has no bar', async ({ browser }) => {
    test.slow(); // several pages or browsers in one test
    const { context, page } = await visitor(browser, { ua: UA.fbIphone, touch: 5 });
    await page.goto('/');
    await ready(page);
    const bar = page.locator(BAR);
    await expect(bar).toBeVisible();
    const close = bar.getByRole('button', { name: 'Close' });
    await close.click();
    await expect(bar).toBeHidden();
    await expect(page.locator('html')).not.toHaveAttribute('data-inapp', /./);
    expect((await box(page, '.nav')).y).toBeLessThanOrEqual(NAV_TOP);
    await page.goto('/get/');
    await ready(page);
    await expect(page.locator(BAR)).toBeHidden();
    expect((await box(page, '.nav')).y).toBeLessThanOrEqual(NAV_TOP);
    await page.reload();
    await expect(page.locator(BAR)).toBeHidden();
    await context.close();
  });

  test('the menu sheet opens under the bar, and the language suggestion keeps its place', async ({ browser }) => {
    test.slow(); // the language card, the cookie card and the menu, one after the other
    const { context, page } = await visitor(browser, { ua: UA.fbAndroid, touch: 5, lang: null, consent: null, motion: true });
    await page.goto('/?geo=IT');
    await ready(page);
    const bar = (await page.locator(BAR).boundingBox())!;
    const ask = page.locator('[data-lang-suggest]');
    await expect(ask).toHaveClass(/is-in/);
    await page.waitForTimeout(700);
    expect(apart(bar, (await ask.boundingBox())!)).toBe(true);
    // One question at a time, as before: the cookie banner waits for the language answer.
    await expect(page.locator('[data-consent-banner]')).toHaveCount(0);
    await ask.locator('[data-ls-dismiss]').click();
    await askConsent(page);
    await page.locator('[data-consent="reject"]').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.locator('#burger').click();
    const menu = page.locator('.nav #menu');
    await expect(menu).toBeVisible();
    await page.waitForTimeout(900);
    const m = (await menu.boundingBox())!;
    expect(m.y).toBeGreaterThanOrEqual(bar.height);
    expect(m.y + m.height).toBeLessThanOrEqual(PHONE.height);
    await context.close();
  });

  for (const [name, v] of [
    ['Safari on an iPhone', { ua: UA.iphone, touch: 5 }],
    ['Chrome on Android', { ua: UA.android, touch: 5 }],
    ['a Mac', { ua: UA.mac, viewport: DESKTOP }],
    ['a Windows laptop', { ua: UA.windows, viewport: DESKTOP }],
  ] as [string, Visitor][]) {
    test(`${name} never sees it`, async ({ browser }) => {
      test.slow(); // several pages or browsers in one test
      const { context, page } = await visitor(browser, v);
      for (const url of ['/', '/get/', '/it/', '/features/stage/', '/faq/']) {
        await page.goto(url);
        await ready(page);
        await expect(page.locator(BAR), url).toBeHidden();
        await expect(page.locator('html'), url).not.toHaveAttribute('data-inapp', /./);
        expect((await box(page, '.nav')).y, url).toBeLessThanOrEqual(NAV_TOP);
      }
      await context.close();
    });
  }
});

test.describe('controls take a tap on 44 × 44px', () => {
  /** Every element of `sel` that is drawn takes a tap on 44 × 44px (read in one go: the 3D home keeps the page busy). */
  const size = async (page: Page, sel: string) => {
    const rects = await page.evaluate((sel) => [...document.querySelectorAll(sel)]
      .filter((e) => e.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true } as CheckVisibilityOptions))
      .map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; }), sel);
    expect(rects.length, sel).toBeGreaterThan(0);
    rects.forEach((r, i) => {
      expect(r.w, `${sel} #${i} width`).toBeGreaterThanOrEqual(44);
      expect(r.h, `${sel} #${i} height`).toBeGreaterThanOrEqual(44);
    });
  };

  for (const lang of ['', 'it/', 'es/']) {
    test(`/${lang} on a phone: header buttons, the hero’s buttons, consent buttons, the language switch`, async ({ browser }) => {
      test.slow(); // the language card, the cookie card and the menu, one after the other
      const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5, consent: null, lang: lang ? (lang.slice(0, 2) as 'it' | 'es') : 'en' });
      await page.goto(`/${lang}`);
      await ready(page);
      await size(page, '.nav > .btn');
      await size(page, '#burger');
      await size(page, '#cta');
      await size(page, '#snd');
      await size(page, '.ft [data-lang-switch] a');
      await size(page, '.ft [data-consent-open]');
      // The cookie card's buttons (it asks past the first screen on a phone).
      await askConsent(page);
      await size(page, '[data-consent-banner] button');
      await page.locator('[data-consent="reject"]').click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      // The open menu's links and its language switch take a tap too.
      await page.locator('#burger').click();
      await expect(page.locator('.nav #menu')).toBeVisible();
      await size(page, '.nav #menu > a:not(.viaweb)');
      await size(page, '.nav #menu [data-lang-switch] a');
      await page.locator('#burger').click();
      // The buttons still sit inside the header's pill.
      const [nav, ...inside] = await rects(page, ['.nav', '.nav > .btn[data-web-cta]', '#burger']);
      for (const [i, r] of inside.entries()) {
        const sel = ['signup', 'burger'][i];
        expect(r.y, sel).toBeGreaterThanOrEqual(nav.y);
        expect(r.y + r.height, sel).toBeLessThanOrEqual(nav.y + nav.height);
        expect(r.x + r.width, sel).toBeLessThanOrEqual(nav.x + nav.width);
      }
      await context.close();
    });
  }

  test('the language switch looks as it did: a 38px pill, the current language on a 30px lime one', async ({ browser }) => {
    const { context, page } = await visitor(browser, { ua: UA.iphone, touch: 5 });
    await page.goto('/');
    await ready(page);
    const sw = page.locator('.ft [data-lang-switch]');
    await sw.scrollIntoViewIfNeeded();
    expect(Math.round((await sw.boundingBox())!.height)).toBe(38);
    const pill = await sw.locator('a[aria-current="page"]').evaluate((a) => {
      const s = getComputedStyle(a, '::before');
      return { h: Math.round(a.getBoundingClientRect().height - parseFloat(s.top) - parseFloat(s.bottom)), bg: s.backgroundColor };
    });
    expect(pill).toEqual({ h: 30, bg: 'rgb(213, 251, 70)' });
    await context.close();
  });

  test('a desktop header: the menu’s links, Log in and Start free', async ({ browser }) => {
    const { context, page } = await visitor(browser, { viewport: DESKTOP });
    await page.goto('/');
    await ready(page);
    await expect(page.locator('#burger')).toBeHidden();
    await expect(page.locator('.nav #menu .lg')).toHaveText('Log in');
    await size(page, '.nav > .btn');
    // The menu's links are words on the bar; what takes the click is 44px tall.
    const links = await page.evaluate(() => [...document.querySelectorAll('.nav #menu > a:not(.viaweb)')].map((a) => Math.round(a.getBoundingClientRect().height)));
    expect(links.length).toBeGreaterThanOrEqual(5);
    links.forEach((h, i) => expect(h, `menu link #${i}`).toBeGreaterThanOrEqual(44));
    await context.close();
  });
});

test.describe('nothing scrolls sideways', () => {
  const widths: [number, number, string, number][] = [
    [375, 812, UA.iphone, 5], [390, 844, UA.android, 5], [820, 1180, UA.mac, 5], [1280, 800, UA.windows, 0], [1440, 900, UA.mac, 0], [1920, 1080, UA.windows, 0],
  ];
  for (const [width, height, ua, touch] of widths) {
    test(`${width}px: home and Get page, in three languages, with and without the in-app bar`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { context, page } = await visitor(browser, { ua, touch, viewport: { width, height } });
      for (const url of ['/', '/get/', '/it/', '/it/get/', '/es/', '/es/get/']) {
        await page.goto(url);
        await ready(page);
        expect(await noSideScroll(page), url).toBe(true);
      }
      await context.close();
      if (width > 820) return;
      const inapp = await visitor(browser, { ua: touch && /iPhone|Macintosh/.test(ua) ? UA.fbIphone : UA.fbAndroid, touch, viewport: { width, height } });
      for (const url of ['/', '/it/get/', '/es/']) {
        await inapp.page.goto(url);
        await ready(inapp.page);
        await expect(inapp.page.locator('[data-inapp-bar]')).toBeVisible();
        expect(await noSideScroll(inapp.page), url).toBe(true);
      }
      await inapp.context.close();
    });
  }
});

/**
 * The rehearsal poll, once a date is locked in, offers the next step: the Get page at
 * the device's own door on a phone, the web sign-up on a computer, in the page's
 * language. The button fits a narrow phone in every language (its words wrap).
 */
test.describe('rehearsal poll: the next step after the result', () => {
  /**
   * Five taps through the poll. Each one is tapped again only while the demo has not answered it yet (some
   * controls toggle, so a second tap after an answer would undo it): the push opens Sara's sheet, her vote
   * presses the day, Done closes the sheet, Leo's Lock in opens the confirm step, Confirm shows the next step.
   */
  const lockIn = async (page: Page) => {
    const drawn = async (sel: string) => (await page.locator(`${sel}:visible`).count()) > 0;
    const steps: [string, () => Promise<boolean>][] = [
      ['[data-rp-push]', () => drawn('[data-rp-sheet] [data-act="vote"][data-i="1"]')],
      ['[data-rp-sheet] [data-act="vote"][data-i="1"]', async () => (await page.locator('[data-rp-sheet] [data-act="vote"][data-i="1"][aria-pressed="true"]').count()) > 0],
      ['[data-rp-sheet] [data-act="done"]', async () => !(await drawn('[data-rp-sheet] [data-act="done"]'))],
      ['[data-rp-phone="leo"] [data-act="lock"]', async () => (await page.locator('[data-rp-phone="leo"] [data-act="lock"][aria-expanded="true"]').count()) > 0],
      ['[data-act="confirm"]', async () => !(await page.locator('[data-rp-next]').evaluate((el) => (el as HTMLElement).hidden))],
    ];
    for (const [sel, answered] of steps) {
      await expect(page.locator(sel).first()).toBeAttached();
      await expect(async () => {
        if (!(await answered())) await page.locator(sel).first().evaluate((el) => (el as HTMLElement).click());
        await expect.poll(answered, { timeout: 4_000 }).toBe(true);
      }).toPass({ timeout: 20_000 });
    }
  };
  for (const [lang, name, v, href] of [
    ['', 'iPhone', { ua: UA.iphone, touch: 5, viewport: { width: 375, height: 667 } }, SIGNUP('site-poll')],
    ['it/', 'Android phone', { ua: UA.android, touch: 5, viewport: { width: 360, height: 740 } }, PLAY('site-poll')],
    ['es/', 'narrow phone (320px)', { ua: UA.iphone, touch: 5, viewport: { width: 320, height: 640 } }, SIGNUP('site-poll')],
    ['', 'Duo closed (466×678)', { ua: UA.android, touch: 5, viewport: { width: 466, height: 678 } }, PLAY('site-poll')],
    ['it/', 'a computer', { ua: UA.windows, touch: 0, viewport: DESKTOP }, SIGNUP('site-poll')],
  ] as [string, string, Visitor, string][]) {
    test(`/${lang}features/rehearsals-polls/ on ${name}: hidden until a date is locked in, then ${/play/.test(href) ? 'Google Play' : 'the web sign-up'}`, async ({ browser }) => {
      test.slow(); // five taps through the poll, each answered by the demo's own animation
      const { context, page } = await visitor(browser, v);
      await page.goto(`/${lang}features/rehearsals-polls/`);
      await ready(page);
      const next = page.locator('[data-rp-next]');
      await expect(next).toBeHidden();
      await lockIn(page);
      await expect(next).toBeVisible();
      const go = page.locator('[data-rp-go]');
      await expect(go).toHaveAttribute('href', href);
      const b = (await go.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(v.viewport!.width);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(await noSideScroll(page)).toBe(true);
      await context.close();
    });
  }
});
