// @vitest-environment jsdom
/**
 * The smart banner never moves the page (PageSpeed CLS, 12-12): Google's
 * mobile test runs as an Android phone, the Android banner is on, and the
 * banner used to open 0.5 s after the first paint, pushing the whole page
 * down by its height (CLS 0.09 of the 0.104 measured).
 *
 * Now a tiny script in <head> (partials/head.html) decides before the first
 * paint whether this visit will see the banner, from the device, the 30-day
 * X and the last switches this browser saw (or the known default), and keeps
 * its room at the top of the page. ui/storeBanner.ts then puts the card in
 * that room already open, so nothing on the page moves; it only gives the
 * room back when the server says no.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initStoreBanner } from '../src/ui/storeBanner';
import { STORE_BANNER_SNOOZE_KEY, STORE_SWITCHES_CACHE_KEY, STORE_SWITCHES_GUESS, storeBannerFor } from '../../src/lib/storeBanner';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const FB = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/520.0.0]';

const HEAD = readFileSync(resolve(__dirname, '../partials/head.html'), 'utf8');
const ROOM_JS = (HEAD.match(/<script data-sbanner-room>([\s\S]*?)<\/script>/) || [])[1] ?? '';
const CSS = readFileSync(resolve(__dirname, '../src/styles/store-banner.css'), 'utf8');
const root = document.documentElement;

/** Runs the <head> script as this device, on this page. */
function head(ua: string, path = '/', search = '', touch = 5) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => touch });
  new Function('loc', ROOM_JS.replace(/\blocation\b/g, 'loc'))({ pathname: path, search });
  return root.getAttribute('data-sbanner-room');
}

beforeEach(() => {
  document.body.innerHTML = '<header class="nav" data-nav></header><main id="main"><h1>Band with a plan</h1></main>';
  for (const a of ['data-sbanner', 'data-sbanner-room']) root.removeAttribute(a);
  root.style.removeProperty('--sb-h');
  document.body.removeAttribute('data-page');
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe('the banner\'s room is kept before the first paint (<head>)', () => {
  it('the script is in the shared <head>, inline (no request before the paint)', () => {
    expect(ROOM_JS.length).toBeGreaterThan(50);
  });

  it('its default switches are the shared ones (src/lib/storeBanner.ts)', () => {
    expect(ROOM_JS).toContain(`android:${STORE_SWITCHES_GUESS.android}`);
    expect(ROOM_JS).toContain(`ios:${STORE_SWITCHES_GUESS.ios}`);
    expect(ROOM_JS).toContain(STORE_SWITCHES_CACHE_KEY);
    expect(ROOM_JS).toContain(STORE_BANNER_SNOOZE_KEY);
  });

  it('Android phone, first visit → room for the banner (the Android switch is on)', () => {
    expect(head(PIXEL)).toBe('android');
  });

  it('the last switches this browser saw win over the default', () => {
    localStorage.setItem(STORE_SWITCHES_CACHE_KEY, JSON.stringify({ android: false, ios: true }));
    expect(head(PIXEL)).toBeNull();
    expect(head(IPHONE)).toBe('ios');
  });

  it('no room on a computer, in Facebook\'s browser, on /get, or after the X', () => {
    expect(head(MAC, '/', '', 0)).toBeNull();
    expect(head(FB)).toBeNull();
    expect(head(PIXEL, '/get/')).toBeNull();
    expect(head(PIXEL, '/it/get/')).toBeNull();
    expect(head(PIXEL, '/get/index.html')).toBeNull();
    expect(head(PIXEL, '/g/mirage-music-nyc')).toBeNull(); // public gig pages never show the banner
    localStorage.setItem(STORE_BANNER_SNOOZE_KEY, String(Date.now() - 1000));
    expect(head(PIXEL)).toBeNull();
  });

  it('same answer as the shared rules (storeBannerFor) on every device, X and switches', () => {
    const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
    const IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0';
    const now = Date.now();
    const devices: [string, number][] = [[IPHONE, 5], [PIXEL, 5], [IPAD, 5], [MAC, 0], [FB, 5], [IG, 5]];
    const snoozes = [null, String(now - 1000), String(now - 31 * 864e5), String(now + 864e5), 'nonsense'];
    const caches = [null, { android: true, ios: true }, { android: false, ios: false }, { android: true, ios: false }, 'broken{'];
    for (const [ua, touch] of devices) for (const snoozedAt of snoozes) for (const cache of caches) {
      localStorage.clear();
      if (snoozedAt) localStorage.setItem(STORE_BANNER_SNOOZE_KEY, snoozedAt);
      if (cache) localStorage.setItem(STORE_SWITCHES_CACHE_KEY, typeof cache === 'string' ? cache : JSON.stringify(cache));
      root.removeAttribute('data-sbanner-room');
      const switches = cache && typeof cache === 'object' ? cache : (cache === 'broken{' ? { android: false, ios: false } : STORE_SWITCHES_GUESS);
      const want = storeBannerFor({ ua, maxTouchPoints: touch, native: false, now, switches, snoozedAt });
      expect(head(ua, '/', '', touch), `${ua.slice(13, 30)} touch ${touch} X ${snoozedAt} cache ${JSON.stringify(cache)}`).toBe(want);
    }
  });

  it('no card 6 s after the room was kept (script blocked, server silent) → the room goes back', () => {
    vi.useFakeTimers();
    try {
      expect(head(PIXEL)).toBe('android');
      vi.advanceTimersByTime(6000);
      expect(root.hasAttribute('data-sbanner-room')).toBe(false);
      expect(head(PIXEL)).toBe('android');
      root.setAttribute('data-sbanner', 'android'); // the card arrived in time: the timer leaves it alone
      vi.advanceTimersByTime(6000);
      expect(root.getAttribute('data-sbanner-room')).toBe('android');
    } finally { vi.useRealTimers(); }
  });

  it('?store-banner=preview reads the query like the shared code (first value wins)', () => {
    localStorage.setItem(STORE_SWITCHES_CACHE_KEY, JSON.stringify({ android: false, ios: false }));
    expect(head(PIXEL, '/', '?store-banner=no&store-banner=preview')).toBeNull();
    expect(head(PIXEL, '/', '?store-banner=%70review')).toBe('android');
  });

  it('?store-banner=preview keeps the room whatever the switches say', () => {
    localStorage.setItem(STORE_SWITCHES_CACHE_KEY, JSON.stringify({ android: false, ios: false }));
    expect(head(PIXEL, '/', '?store-banner=preview')).toBe('android');
  });

  it('the room and the card have the same height by construction (one fixed card height)', () => {
    expect(CSS).toMatch(/--sb-card:\s*\d+px/);
    expect(CSS).toMatch(/\.sbanner\s*\{[^}]*min-height:\s*var\(--sb-card\)/);
    expect(CSS).toMatch(/--sb-room:\s*calc\([^;]*8px \+ var\(--sb-card\)\)/);
    expect(CSS).toMatch(/html\[data-sbanner-room\] body\s*\{\s*padding-top:\s*var\(--sb-room\)/);
  });
});

describe('the card goes into its room without moving the page (ui/storeBanner.ts)', () => {
  it('room kept + switch on → the card arrives already open and the room is handed over', async () => {
    root.setAttribute('data-sbanner-room', 'android');
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: async () => ({ android: true, ios: false }) });
    const slot = document.querySelector<HTMLElement>('[data-store-banner-slot]')!;
    expect(slot).not.toBeNull();
    expect(slot.classList.contains('is-open')).toBe(true);
    expect(root.hasAttribute('data-sbanner-room')).toBe(false);
    expect(root.getAttribute('data-sbanner')).toBe('android');
  });

  it('room kept but the server says no → the room is given back, no card', async () => {
    root.setAttribute('data-sbanner-room', 'android');
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: async () => ({ android: false, ios: false }) });
    expect(document.querySelector('[data-store-banner-slot]')).toBeNull();
    expect(root.hasAttribute('data-sbanner-room')).toBe(false);
  });

  it('the server\'s answer is remembered for the next page (the <head> reads it)', async () => {
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: async () => ({ android: true, ios: true }) });
    expect(JSON.parse(localStorage.getItem(STORE_SWITCHES_CACHE_KEY)!)).toEqual({ android: true, ios: true });
  });

  it('no answer from the server → nothing remembered, no card, room given back', async () => {
    root.setAttribute('data-sbanner-room', 'android');
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: async () => null });
    expect(localStorage.getItem(STORE_SWITCHES_CACHE_KEY)).toBeNull();
    expect(document.querySelector('[data-store-banner-slot]')).toBeNull();
    expect(root.hasAttribute('data-sbanner-room')).toBe(false);
  });
});
