import { describe, expect, it } from 'vitest';
import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  STORE_BANNER_SNOOZE_MS,
  isSnoozed,
  previewSwitches,
  storeBadge,
  parseStoreSwitches,
  storeBannerFor,
  storeOsOf,
  storeUrlFor,
} from '../storeBanner';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadOld: 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  ipadDesktopMode: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  pixel: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  facebookIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0]',
  instagramAndroid: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 350.0.0',
};

const ON = { android: true, ios: true };
const NOW = Date.UTC(2026, 11, 8, 15, 0, 0);
const base = { ua: UA.iphone, maxTouchPoints: 5, native: false, switches: ON, snoozedAt: null, now: NOW };

describe('storeOsOf: which store fits the device', () => {
  it('iPhone and iPad (also iPadOS in desktop mode) → App Store', () => {
    expect(storeOsOf(UA.iphone, 5)).toBe('ios');
    expect(storeOsOf(UA.ipadOld, 5)).toBe('ios');
    expect(storeOsOf(UA.ipadDesktopMode, 5)).toBe('ios');
  });
  it('Android phones and tablets → Google Play', () => {
    expect(storeOsOf(UA.pixel, 5)).toBe('android');
    expect(storeOsOf(UA.androidTablet, 10)).toBe('android');
  });
  it('a computer gets no store: Mac (no touch), Windows, Linux, ChromeOS', () => {
    expect(storeOsOf(UA.mac, 0)).toBeNull();
    expect(storeOsOf(UA.windows, 10)).toBeNull();
    expect(storeOsOf(UA.linux, 0)).toBeNull();
    expect(storeOsOf(UA.chromebook, 10)).toBeNull();
    expect(storeOsOf('', 0)).toBeNull();
  });
});

describe('parseStoreSwitches: the remote switches fail closed', () => {
  it('reads the RPC answer', () => {
    expect(parseStoreSwitches({ android: true, ios: false })).toEqual({ android: true, ios: false });
  });
  it('anything that is not a clear true is off', () => {
    expect(parseStoreSwitches(null)).toEqual({ android: false, ios: false });
    expect(parseStoreSwitches(undefined)).toEqual({ android: false, ios: false });
    expect(parseStoreSwitches('on')).toEqual({ android: false, ios: false });
    expect(parseStoreSwitches({ android: 'true', ios: 1 })).toEqual({ android: false, ios: false });
    expect(parseStoreSwitches([{ android: true }])).toEqual({ android: false, ios: false });
  });
});

describe('isSnoozed: the close button hides it for 30 days', () => {
  it('closed less than 30 days ago → hidden', () => {
    expect(isSnoozed(String(NOW - 1000), NOW)).toBe(true);
    expect(isSnoozed(String(NOW - STORE_BANNER_SNOOZE_MS + 60_000), NOW)).toBe(true);
  });
  it('30 days later it comes back', () => {
    expect(isSnoozed(String(NOW - STORE_BANNER_SNOOZE_MS), NOW)).toBe(false);
    expect(isSnoozed(String(NOW - STORE_BANNER_SNOOZE_MS - 1), NOW)).toBe(false);
  });
  it('nothing saved, or junk → not snoozed', () => {
    expect(isSnoozed(null, NOW)).toBe(false);
    expect(isSnoozed('', NOW)).toBe(false);
    expect(isSnoozed('yes', NOW)).toBe(false);
  });
  it('a time in the future (clock moved) does not hide it for ever', () => {
    expect(isSnoozed(String(NOW + 400 * 24 * 3600 * 1000), NOW)).toBe(false);
  });
});

describe('storeBannerFor: when the banner shows, and for which store', () => {
  it('iPhone with the iOS switch on → ios', () => {
    expect(storeBannerFor(base)).toBe('ios');
  });
  it('Android phone with the Android switch on → android', () => {
    expect(storeBannerFor({ ...base, ua: UA.pixel })).toBe('android');
  });
  it('both switches off (the default) → hidden everywhere', () => {
    const off = { android: false, ios: false };
    expect(storeBannerFor({ ...base, switches: off })).toBeNull();
    expect(storeBannerFor({ ...base, ua: UA.pixel, switches: off })).toBeNull();
  });
  it('each switch only opens its own store', () => {
    expect(storeBannerFor({ ...base, switches: { android: true, ios: false } })).toBeNull();
    expect(storeBannerFor({ ...base, ua: UA.pixel, switches: { android: false, ios: true } })).toBeNull();
  });
  it('never inside the native app', () => {
    expect(storeBannerFor({ ...base, native: true })).toBeNull();
    expect(storeBannerFor({ ...base, ua: UA.pixel, native: true })).toBeNull();
  });
  it('never on a computer', () => {
    expect(storeBannerFor({ ...base, ua: UA.mac, maxTouchPoints: 0 })).toBeNull();
    expect(storeBannerFor({ ...base, ua: UA.windows })).toBeNull();
  });
  it('closed in the last 30 days → hidden', () => {
    expect(storeBannerFor({ ...base, snoozedAt: String(NOW - 5 * 24 * 3600 * 1000) })).toBeNull();
    expect(storeBannerFor({ ...base, snoozedAt: String(NOW - 31 * 24 * 3600 * 1000) })).toBe('ios');
  });
  it('not in Facebook or Instagram in-app browsers (the site shows its own way-out bar there)', () => {
    expect(storeBannerFor({ ...base, ua: UA.facebookIphone })).toBeNull();
    expect(storeBannerFor({ ...base, ua: UA.instagramAndroid })).toBeNull();
  });
});

describe('storeUrlFor', () => {
  it('App Store page of BandWith', () => {
    expect(APP_STORE_URL).toBe('https://apps.apple.com/app/id6833975020');
    expect(storeUrlFor('ios', 'site')).toBe(APP_STORE_URL);
  });
  it('Google Play listing of fun.bandwith.app, with where the tap came from', () => {
    expect(PLAY_STORE_URL).toBe('https://play.google.com/store/apps/details?id=fun.bandwith.app');
    const u = new URL(storeUrlFor('android', 'app'));
    expect(u.origin + u.pathname).toBe('https://play.google.com/store/apps/details');
    expect(u.searchParams.get('id')).toBe('fun.bandwith.app');
    expect(u.searchParams.get('referrer')).toBe('utm_source=bandwith_web&utm_medium=smart_banner&utm_content=app');
  });
});

describe('previewSwitches: ?store-banner=preview shows it before the switch is flipped', () => {
  it('only the exact value turns both on, and the X is ignored for the preview', () => {
    expect(previewSwitches('?store-banner=preview')).toEqual({ android: true, ios: true });
    expect(previewSwitches('?x=1&store-banner=preview')).toEqual({ android: true, ios: true });
    expect(previewSwitches('')).toBeNull();
    expect(previewSwitches('?store-banner=1')).toBeNull();
    expect(previewSwitches('?store-banner=on')).toBeNull();
  });
});

describe('storeBadge: the official badge, self-hosted, in the page language', () => {
  it('each language has its own badge and the badge’s own words as alt', () => {
    expect(storeBadge('ios', 'en')).toMatchObject({ src: '/badges/app-store-en.svg', alt: 'Download on the App Store' });
    expect(storeBadge('ios', 'it')).toMatchObject({ src: '/badges/app-store-it.svg', alt: 'Scarica su App Store' });
    expect(storeBadge('ios', 'es')).toMatchObject({ src: '/badges/app-store-es.svg', alt: 'Consíguelo en el App Store' });
    expect(storeBadge('ios', 'fr')).toMatchObject({ src: '/badges/app-store-fr.svg', alt: 'Télécharger dans l’App Store' });
    expect(storeBadge('ios', 'de')).toMatchObject({ src: '/badges/app-store-de.svg', alt: 'Laden im App Store' });
    expect(storeBadge('ios', 'pt')).toMatchObject({ src: '/badges/app-store-pt.svg', alt: 'Baixar na App Store' });
    expect(storeBadge('android', 'en')).toMatchObject({ src: '/badges/google-play-en.png', alt: 'Get it on Google Play' });
    expect(storeBadge('android', 'it')).toMatchObject({ src: '/badges/google-play-it.png', alt: 'Disponibile su Google Play' });
    expect(storeBadge('android', 'es')).toMatchObject({ src: '/badges/google-play-es.png', alt: 'Disponible en Google Play' });
    expect(storeBadge('android', 'fr')).toMatchObject({ src: '/badges/google-play-fr.png', alt: 'Disponible sur Google Play' });
    expect(storeBadge('android', 'de')).toMatchObject({ src: '/badges/google-play-de.png', alt: 'Jetzt bei Google Play' });
    expect(storeBadge('android', 'pt')).toMatchObject({ src: '/badges/google-play-pt.png', alt: 'Disponível no Google Play' });
  });
  it('a language with no badge falls back to English', () => {
    expect(storeBadge('ios', 'ja').src).toBe('/badges/app-store-en.svg');
    expect(storeBadge('android', '').src).toBe('/badges/google-play-en.png');
  });
  it('drawn at the artwork’s own proportions (never stretched)', () => {
    expect(storeBadge('ios', 'en')).toMatchObject({ width: 120, height: 40 });
    expect(storeBadge('ios', 'fr')).toMatchObject({ width: 127, height: 40 });
    expect(storeBadge('android', 'it')).toMatchObject({ width: 155, height: 60 });
  });
  it('every badge file is in the repo, unchanged-name, for the app; the site has its three languages', async () => {
    const { existsSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { existsSync: (p: string) => boolean };
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    for (const l of ['en', 'it', 'es', 'fr', 'de', 'pt'])
      for (const os of ['ios', 'android'] as const) expect(existsSync(`${cwd}/public${storeBadge(os, l).src}`), `${os} ${l}`).toBe(true);
    for (const l of ['en', 'it', 'es'])
      for (const os of ['ios', 'android'] as const) expect(existsSync(`${cwd}/site/public${storeBadge(os, l).src}`), `site ${os} ${l}`).toBe(true);
  });
});
