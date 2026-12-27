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
/**
 * App Store Connect's provider token (Analytics, Campaigns): with it every App Store link carries a campaign (`pt` and
 * `ct`), and the console says which link brought the install. Empty until the owner copies it from there: the links stay plain.
 */
export const APPLE_PROVIDER_TOKEN = '';
/** The App Store page, with where the tap came from once there is a token (`ct` takes 30 characters at most). */
export const appStoreUrlFrom = (campaign: string, token: string = APPLE_PROVIDER_TOKEN): string =>
  token ? `${APP_STORE_URL}?pt=${encodeURIComponent(token)}&ct=${encodeURIComponent(campaign.slice(0, 30))}&mt=8` : APP_STORE_URL;
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=fun.bandwith.app';

/** localStorage: when the visitor closed the banner (ms since epoch). */
export const STORE_BANNER_SNOOZE_KEY = 'bw-store-banner-closed';
export const STORE_BANNER_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * localStorage: the last switches the server gave this browser (JSON). The
 * site's <head> (site/partials/head.html) reads it before the first paint to
 * keep the banner's room, so the page never moves when the card arrives.
 */
export const STORE_SWITCHES_CACHE_KEY = 'bw-store-banner-switches';

/**
 * What the <head> assumes on a first visit, before any answer: the switches
 * as they are in production (Android on since 12-09, iOS since 12-27, when
 * the App Store released the app). A wrong guess costs one small move on a first visit,
 * never a wrong banner: the server's answer still decides. Change it with the
 * switch (site/test/store-banner-room.test.ts keeps the <head> in step).
 */
export const STORE_SWITCHES_GUESS: StoreSwitches = { android: true, ios: true };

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
  if (os === 'ios') return appStoreUrlFrom(`${spot}-banner`);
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

type BadgeWords = { ios: string; android: string };

/** The words printed on each badge (its alt): the stores' own, per language. */
const BADGE_WORDS: Record<string, BadgeWords> = {
  en: { ios: 'Download on the App Store', android: 'Get it on Google Play' },
  it: { ios: 'Scarica su App Store', android: 'Disponibile su Google Play' },
  es: { ios: 'Consíguelo en el App Store', android: 'Disponible en Google Play' },
  fr: { ios: 'Télécharger dans l’App Store', android: 'Disponible sur Google Play' },
  de: { ios: 'Laden im App Store', android: 'Jetzt bei Google Play' },
  pt: { ios: 'Baixar na App Store', android: 'Disponível no Google Play' },
};

/**
 * The official badge in the page's language, self-hosted and unchanged
 * (public/badges and site/public/badges, README there: sources, never edit
 * the files). Apple's black "Download on the App Store" is 40 px tall (the
 * French one is a little wider); Google's PNG (646×250) carries its own clear
 * space and is drawn 60 px tall so the visible badge matches Apple's. A
 * language with no badge gets the English one.
 */
export function storeBadge(os: StoreOs, lang: string): StoreBadge {
  const l = Object.prototype.hasOwnProperty.call(BADGE_WORDS, lang) ? lang : 'en';
  if (os === 'ios') return { src: `/badges/app-store-${l}.svg`, alt: BADGE_WORDS[l].ios, width: l === 'fr' ? 127 : 120, height: 40 };
  return { src: `/badges/google-play-${l}.png`, alt: BADGE_WORDS[l].android, width: 155, height: 60 };
}
