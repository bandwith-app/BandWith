/**
 * "Get the app" smart banner: a branded strip at the top of bandwith.fun and
 * app.bandwith.fun on a phone or tablet browser, with the official App Store
 * or Google Play badge as its button (docs/plans/apk-to-play.md, "Smart
 * banner").
 *
 * - iPhone / iPad → the App Store page; Android → the Google Play listing.
 *   Never on a computer, never inside the native app, never in Facebook's or
 *   Instagram's in-app browser (the site shows its own way-out bar there).
 * - Two remote switches, `store_banner_ios` and `store_banner_android`
 *   (rows of public.app_flags, read by anyone through the RPC
 *   `bw_store_banner`, migration 229). They are OFF by default and the
 *   banner fails closed: no answer → no banner.
 * - The close button hides it for 30 days (localStorage on that site).
 *
 * Pure and import-free: the site (site/src/ui/storeBanner.ts) and the web app
 * (src/app/components/layout/StoreBanner.tsx) both use it.
 */
export type StoreOs = 'ios' | 'android';
export type StoreSpot = 'site' | 'app';

export interface StoreSwitches {
  android: boolean;
  ios: boolean;
}

export const APP_STORE_URL = 'https://apps.apple.com/app/id6833975020';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=fun.bandwith.app';

/** localStorage: when the visitor closed the banner (ms since epoch). */
export const STORE_BANNER_SNOOZE_KEY = 'bw-store-banner-closed';
export const STORE_BANNER_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The store for this device, or null on a computer. iPadOS Safari says it is
 * a Mac; a Mac has no touch screen, so a "Macintosh" with more than one touch
 * point is an iPad. ChromeOS says Linux / CrOS, never Android.
 */
export function storeOsOf(ua: string, maxTouchPoints: number): StoreOs | null {
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return null;
}

/** Facebook's and Instagram's in-app browsers (same test as site/src/core/inApp.ts). */
export function isInAppBrowser(ua: string): boolean {
  return /Instagram|FBAN|FBAV|FB_IAB/.test(ua);
}

/** The RPC's answer as switches: only a real `true` turns one on. */
export function parseStoreSwitches(data: unknown): StoreSwitches {
  const o = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  return { android: o.android === true, ios: o.ios === true };
}

/**
 * `?store-banner=preview` on any page: both switches on for this page view,
 * so the banner can be checked on a phone before a switch is flipped. It
 * changes nothing for anyone else; the device and in-app rules still apply.
 */
export function previewSwitches(search: string): StoreSwitches | null {
  return new URLSearchParams(search).get('store-banner') === 'preview' ? { android: true, ios: true } : null;
}

/** Closed less than 30 days ago. A time in the future (clock changed) does not count. */
export function isSnoozed(closedAt: string | null | undefined, now: number): boolean {
  if (!closedAt) return false;
  const t = Number(closedAt);
  if (!Number.isFinite(t) || t <= 0 || t > now) return false;
  return now - t < STORE_BANNER_SNOOZE_MS;
}

export interface StoreBannerInput {
  ua: string;
  maxTouchPoints: number;
  /** Running inside the Capacitor app. */
  native: boolean;
  switches: StoreSwitches;
  /** STORE_BANNER_SNOOZE_KEY's value. */
  snoozedAt: string | null;
  now: number;
}

/** Which store's banner to show, or null for none. */
export function storeBannerFor(i: StoreBannerInput): StoreOs | null {
  if (i.native) return null;
  if (isInAppBrowser(i.ua)) return null;
  const os = storeOsOf(i.ua, i.maxTouchPoints);
  if (!os || !i.switches[os]) return null;
  if (isSnoozed(i.snoozedAt, i.now)) return null;
  return os;
}

/** The store link. Google Play carries where the tap came from (install referrer). */
export function storeUrlFor(os: StoreOs, spot: StoreSpot): string {
  if (os === 'ios') return APP_STORE_URL;
  return PLAY_STORE_URL + '&referrer=' + encodeURIComponent('utm_source=bandwith_web&utm_medium=smart_banner&utm_content=' + spot);
}

export interface StoreBadge {
  src: string;
  /** The badge's own words, as the stores give them (the image is the button's label). */
  alt: string;
  /** Drawn size in CSS px: the official artwork, never stretched (Apple 120×40, Google 646×250 with its padding). */
  width: number;
  height: number;
}

/**
 * The official badges, unchanged (Apple: black "Download on the App Store";
 * Google: "Get it on Google Play" with its built-in clear space). Only the
 * English artwork for now; a localized badge goes here once it is in the
 * repo, with its own alt.
 */
export function storeBadge(os: StoreOs): StoreBadge {
  if (os === 'ios')
    return { src: 'https://developer.apple.com/assets/elements/badges/download-on-the-app-store.svg', alt: 'Download on the App Store', width: 120, height: 40 };
  return { src: 'https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png', alt: 'Get it on Google Play', width: 155, height: 60 };
}
