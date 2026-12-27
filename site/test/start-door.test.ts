// @vitest-environment jsdom
/**
 * "Start free" goes where the visitor's device gets the app (core/startDoor.ts): Google Play on Android with the
 * button's spot as its referrer, the App Store on Apple's devices only with store_banner_ios on, the browser on a
 * computer; under it a quiet "or use it in your browser". The page itself never sends anybody anywhere.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initStartDoor, setStart, startDoorOf, startHref } from '../src/core/startDoor';
import { initTracking, platformOf } from '../src/core/track';
import { PLAY_URL, signupUrl } from '../src/content/site';
import { APP_STORE_URL, STORE_SWITCHES_CACHE_KEY, STORE_SWITCHES_GUESS } from '../../src/lib/storeBanner';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

const SITE = resolve(__dirname, '..');
const HEAD = readFileSync(resolve(SITE, 'partials/head.html'), 'utf8');
const EARLY = /<script data-start-door>([\s\S]*?)<\/script>/.exec(HEAD)![1];

const droid = (what: string, more = '') => `Mozilla/5.0 (Linux; Android 15; ${what}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 ${more}Safari/537.36`;
const apple = (what: string, more = '') => `Mozilla/5.0 (${what} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1${more}`;
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

/** [device, user agent, touch points, with the Apple switch off, with it on] */
const DEVICES: [string, string, number, string, string][] = [
  ['Android phone', droid('Pixel 9', 'Mobile '), 5, 'android', 'android'],
  ['Android tablet', droid('SM-X910'), 5, 'android', 'android'],
  ['Android phone inside Instagram', droid('Pixel 9; wv', 'Version/4.0 Mobile ') + ' Instagram 360.0.0.30.109 Android', 5, 'android', 'android'],
  ['Android phone inside Facebook', droid('Pixel 9; wv', 'Version/4.0 Mobile ') + ' [FB_IAB/FB4A;FBAV/520.0.0;]', 5, 'android', 'android'],
  ['Amazon tablet', 'Mozilla/5.0 (Linux; Android 11; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/130.4.1 like Chrome/130.0.0.0 Safari/537.36', 5, 'web', 'web'],
  ['Huawei without Google', droid('NOH-NX9; HMSCore 6.13.0.302', 'HuaweiBrowser/15.0.4.312 Mobile '), 5, 'web', 'web'],
  ['Huawei with Google', droid('ELE-L29; HMSCore 6.13.0.302; GMSCore 24.45.33', 'HuaweiBrowser/15.0.4.312 Mobile '), 5, 'android', 'android'],
  ['iPhone', apple('iPhone; CPU iPhone OS 18_1'), 5, 'web', 'ios'],
  ['iPad that says so', apple('iPad; CPU OS 18_1'), 5, 'web', 'ios'],
  ['iPad that says it is a Mac', MAC, 5, 'web', 'ios'],
  ['iPhone inside Instagram', apple('iPhone; CPU iPhone OS 18_1', ' Instagram 360.0.0.30.109'), 5, 'web', 'ios'],
  ['iPhone inside Facebook', apple('iPhone; CPU iPhone OS 18_1', ' [FBAN/FBIOS;FBAV/520.0.0]'), 5, 'web', 'ios'],
  ['Mac', MAC, 0, 'web', 'web'],
  ['Windows with a touch screen', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 10, 'web', 'web'],
  ['Chromebook', 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 10, 'web', 'web'],
];

const root = document.documentElement;
const play = (spot: string) => `${PLAY_URL}&referrer=${encodeURIComponent(`utm_source=bandwith_web&utm_medium=start_button&utm_content=${spot}`)}`;
/** The <head> script on this device. */
function early(ua: string, touch: number, search = '') {
  new Function('navigator', 'location', EARLY)({ userAgent: ua, maxTouchPoints: touch }, { search });
  return root.dataset.store ?? 'web';
}
const cta = (spot: string) => document.querySelector<HTMLAnchorElement>(`#${spot}`)!;

beforeEach(() => {
  localStorage.clear();
  delete root.dataset.store;
  history.replaceState(null, '', '/');
  document.body.innerHTML =
    `<a id="site-nav" data-web-cta href="${signupUrl('site-nav')}">Start free</a><a id="site-hero" data-web-cta href="${signupUrl('site-hero')}">Start free</a>` +
    `<a id="quiet" class="viaweb" href="${signupUrl('site-hero')}">or use it in your browser</a><a id="get" data-door="web" href="${signupUrl('site-get-web')}">Create your account</a>`;
});
afterEach(() => { vi.restoreAllMocks(); delete root.dataset.store; });

describe('the door, device by device', () => {
  for (const [name, ua, touch, off, on] of DEVICES) {
    it(`${name}: ${off}${on === off ? '' : `, ${on} once the Apple app is out`}; the <head> says the same before the first paint`, () => {
      expect(startDoorOf(ua, touch, false)).toBe(off);
      expect(startDoorOf(ua, touch, true)).toBe(on);
      expect(early(ua, touch)).toBe(off);
      delete root.dataset.store;
      localStorage.setItem(STORE_SWITCHES_CACHE_KEY, JSON.stringify({ android: true, ios: true }));
      expect(early(ua, touch)).toBe(on);
    });
  }

  it('the <head> starts from the same guess as the rest of the site', () => {
    expect(EARLY).toContain(`ios:${STORE_SWITCHES_GUESS.ios}`);
    expect(EARLY).toContain(STORE_SWITCHES_CACHE_KEY);
  });
});

describe('the buttons', () => {
  const [, ANDROID] = DEVICES[0], [, IPHONE] = DEVICES[7];

  it('Android: Google Play with the spot in the referrer; the quiet link and the Get page’s own door stay the browser', async () => {
    const asked = vi.fn();
    await initStartDoor({ ua: ANDROID, touch: 5, switches: asked });
    expect(cta('site-nav').href).toBe(play('site-nav'));
    expect(cta('site-hero').href).toBe(play('site-hero'));
    expect(cta('quiet').href).toBe(signupUrl('site-hero'));
    expect(cta('get').href).toBe(signupUrl('site-get-web'));
    expect(asked).not.toHaveBeenCalled();
  });

  it('iPhone: the browser until the server says the Apple app is out, then the App Store; back to the browser if it is turned off', async () => {
    await initStartDoor({ ua: IPHONE, touch: 5, switches: async () => ({ android: true, ios: false }) });
    expect([cta('site-hero').href, root.dataset.store]).toEqual([signupUrl('site-hero'), undefined]);
    await initStartDoor({ ua: IPHONE, touch: 5, switches: async () => ({ android: true, ios: true }) });
    expect([cta('site-hero').href, root.dataset.store]).toEqual([APP_STORE_URL, 'ios']);
    await initStartDoor({ ua: IPHONE, touch: 5, switches: async () => ({ android: true, ios: false }) });
    expect([cta('site-hero').href, root.dataset.store]).toEqual([signupUrl('site-hero'), undefined]);
  });

  it('iPhone, no answer from the server: the browser', async () => {
    await initStartDoor({ ua: IPHONE, touch: 5, switches: async () => null });
    expect(cta('site-hero').href).toBe(signupUrl('site-hero'));
  });

  it('a computer: nothing changes', async () => {
    const before = document.body.innerHTML;
    await initStartDoor({ ua: MAC, touch: 0 });
    expect([document.body.innerHTML, root.dataset.store]).toEqual([before, undefined]);
  });

  it('a button that turns into something else (the home’s sentence) and back', async () => {
    await initStartDoor({ ua: ANDROID, touch: 5 });
    const a = cta('site-hero');
    setStart(a, '#page');
    expect([a.getAttribute('href'), a.dataset.spot]).toEqual(['#page', undefined]);
    setStart(a, signupUrl('site-hero'));
    expect(a.href).toBe(play('site-hero'));
  });

  it('platform_click still says which button it was, and which store', async () => {
    expect(platformOf(startHref('site-hero', 'android'))).toEqual({ platform: 'android', spot: '' });
    expect(platformOf(startHref('site-hero', 'ios'))).toEqual({ platform: 'ios', spot: '' });
    const gtag = vi.fn();
    window.gtag = gtag;
    root.setAttribute('data-consent', 'granted');
    initTracking();
    await initStartDoor({ ua: ANDROID, touch: 5 });
    document.addEventListener('click', (e) => e.preventDefault(), { once: true });
    cta('site-nav').click();
    document.addEventListener('click', (e) => e.preventDefault(), { once: true });
    cta('quiet').click();
    const said = gtag.mock.calls.filter((c) => c[1] === 'platform_click').map((c) => [c[2].platform, c[2].link_spot]);
    expect(said).toEqual([['android', 'site-nav'], ['web', 'site-hero']]);
    root.removeAttribute('data-consent');
    delete window.gtag;
  });
});

describe('the pages', () => {
  it('nothing leaves by itself: no script here sets the address of the page', () => {
    for (const f of [EARLY, readFileSync(resolve(SITE, 'src/core/startDoor.ts'), 'utf8')]) expect(f).not.toMatch(/location\.(href|assign|replace)|window\.open/);
  });

  it('every "Start free" of a page body has the quiet link right after it, with its own spot, in the three languages; the header has it in the menu', () => {
    const words = { en: 'or use it in your browser', it: 'o usalo dal browser', es: 'o úsalo en el navegador' };
    for (const rel of Object.values(PAGES)) for (const lang of ['en', 'it', 'es'] as const) {
      const doc = new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
      const spots = (sel: string) => [...doc.querySelectorAll<HTMLAnchorElement>(sel)].map((a) => new URL(a.href).searchParams.get('src'));
      expect(spots('main a[data-web-cta], main a[data-web-door], main a[data-rp-go]'), rel).toEqual(spots('main a.viaweb'));
      for (const a of doc.querySelectorAll('main a.viaweb')) expect(a.textContent, `${lang} ${rel}`).toBe(words[lang]);
      expect(spots('#menu a.viaweb'), rel).toEqual(['site-menu']);
    }
  }, 60_000);
});
