// @vitest-environment jsdom
/**
 * "Get the app" smart banner on bandwith.fun (ui/storeBanner.ts, logic in
 * src/lib/storeBanner.ts): every page but /get, phone and tablet browsers
 * only, behind the store's remote switch (off by default), closed for 30
 * days with the X. A tap on the badge is a platform_click (spot
 * store_banner); the X sends store_banner_dismiss, both only after a yes to
 * analytics.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initStoreBanner } from '../src/ui/storeBanner';
import { initTracking, platformOf } from '../src/core/track';
import { STORE_BANNER_SNOOZE_KEY } from '../../src/lib/storeBanner';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const FB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/520.0.0]';

const ON = async () => ({ android: true, ios: true });
const OFF = async () => ({ android: false, ios: false });
const banner = () => document.querySelector<HTMLElement>('[data-store-banner]');

beforeEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-sbanner');
  document.documentElement.style.removeProperty('--sb-h');
  document.body.removeAttribute('data-page');
  document.documentElement.removeAttribute('data-consent');
  localStorage.clear();
  delete (window as { gtag?: unknown }).gtag;
});
afterEach(() => vi.restoreAllMocks());

describe('the store banner on the site', () => {
  it('iPhone, iOS switch on → the banner, the official App Store badge is the link', async () => {
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: ON });
    const b = banner();
    expect(b).not.toBeNull();
    expect(b!.getAttribute('role')).toBe('region');
    expect(b!.getAttribute('aria-label')).toBe('Get the BandWith app');
    const a = b!.querySelector<HTMLAnchorElement>('a')!;
    expect(a.href).toBe('https://apps.apple.com/app/id6833975020');
    expect(a.dataset.door).toBe('store_banner');
    expect(a.querySelector('img')!.alt).toBe('Download on the App Store');
    const close = b!.querySelector<HTMLButtonElement>('button')!;
    expect(close.getAttribute('aria-label')).toBe('Close');
  });

  it('Android, Android switch on → Google Play with the site as the install referrer', async () => {
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: ON });
    const a = banner()!.querySelector<HTMLAnchorElement>('a')!;
    expect(a.href).toContain('https://play.google.com/store/apps/details?id=fun.bandwith.app');
    expect(a.href).toContain('utm_content%3Dsite');
    expect(a.querySelector('img')!.alt).toBe('Get it on Google Play');
  });

  it('in the page\'s flow, first in <body>: it pushes the page down and never covers it', async () => {
    document.body.innerHTML = '<header class="nav" data-nav></header><main id="main"><h1>Run the band</h1></main>';
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: ON });
    const slot = document.body.firstElementChild as HTMLElement;
    expect(slot.hasAttribute('data-store-banner-slot')).toBe(true);
    expect(slot.contains(banner())).toBe(true);
    expect(getComputedStyle(slot).position).not.toBe('fixed');
    expect(document.documentElement.getAttribute('data-sbanner')).toBe('ios');
    expect(document.documentElement.style.getPropertyValue('--sb-h')).toMatch(/^\d+px$/);
    banner()!.querySelector<HTMLButtonElement>('button')!.click();
    expect(document.querySelector('[data-store-banner-slot]')).toBeNull();
    expect(document.documentElement.hasAttribute('data-sbanner')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--sb-h')).toBe('');
  });

  it('the badge is the one in the page\'s language (English here) and keeps its own words', async () => {
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: ON });
    const a = banner()!.querySelector<HTMLAnchorElement>('a')!;
    expect(a.querySelector('img')!.getAttribute('src')).toBe('/badges/app-store-en.svg');
    expect(a.hasAttribute('data-i18n-skip')).toBe(true);
  });

  it('switches off (the default) → nothing', async () => {
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: OFF });
    expect(banner()).toBeNull();
  });

  it('no answer from the server → nothing', async () => {
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: async () => null });
    expect(banner()).toBeNull();
  });

  it('never on the Get page, never on a computer, never in an in-app browser (no server call)', async () => {
    const switches = vi.fn(ON);
    document.body.dataset.page = 'get';
    await initStoreBanner({ ua: IPHONE, touch: 5, switches });
    document.body.removeAttribute('data-page');
    await initStoreBanner({ ua: MAC, touch: 0, switches });
    await initStoreBanner({ ua: FB, touch: 5, switches });
    expect(banner()).toBeNull();
    expect(switches).not.toHaveBeenCalled();
  });

  it('the X closes it for 30 days', async () => {
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: ON });
    banner()!.querySelector<HTMLButtonElement>('button')!.click();
    expect(banner()).toBeNull();
    expect(Math.abs(Number(localStorage.getItem(STORE_BANNER_SNOOZE_KEY)) - Date.now())).toBeLessThan(5000);
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: ON });
    expect(banner()).toBeNull();
  });

  it('closing sends store_banner_dismiss only after a yes to analytics', async () => {
    const gtag = vi.fn();
    (window as { gtag?: unknown }).gtag = gtag;
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: ON });
    banner()!.querySelector<HTMLButtonElement>('button')!.click();
    expect(gtag).not.toHaveBeenCalled();

    localStorage.clear();
    document.documentElement.setAttribute('data-consent', 'granted');
    await initStoreBanner({ ua: PIXEL, touch: 5, switches: ON });
    banner()!.querySelector<HTMLButtonElement>('button')!.click();
    expect(gtag).toHaveBeenCalledWith('event', 'store_banner_dismiss', expect.objectContaining({ platform: 'android' }));
  });

  it('a tap on the badge is a platform_click from the store banner, only after a yes', async () => {
    const gtag = vi.fn();
    (window as { gtag?: unknown }).gtag = gtag;
    document.documentElement.setAttribute('data-consent', 'granted');
    initTracking();
    await initStoreBanner({ ua: IPHONE, touch: 5, switches: ON });
    const a = banner()!.querySelector<HTMLAnchorElement>('a')!;
    a.addEventListener('click', (e) => e.preventDefault());
    a.click();
    expect(gtag).toHaveBeenCalledWith('event', 'platform_click', expect.objectContaining({ platform: 'ios', link_spot: 'store_banner' }));
  });

  it('the App Store page counts as the iOS way in', () => {
    expect(platformOf('https://apps.apple.com/app/id6833975020')).toEqual({ platform: 'ios', spot: '' });
  });
});
