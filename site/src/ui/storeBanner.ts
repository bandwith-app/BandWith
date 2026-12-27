/**
 * "Get the app" smart banner on bandwith.fun: a card at the top of every page
 * but /get (which is the install page already), on phone and tablet browsers,
 * with the official App Store or Google Play badge as its button. Who sees it
 * and when: src/lib/storeBanner.ts (shared with the web app).
 *
 * - The two remote switches come from the public RPC bw_store_banner
 *   (migration 229); off by default, no answer → no banner. Flipping one needs
 *   no deploy (docs/plans/apk-to-play.md, "Smart banner").
 * - The X hides it for 30 days and sends store_banner_dismiss; a tap on the
 *   badge is a platform_click with link_spot store_banner (core/track.ts).
 *   Both only after a yes to analytics.
 * - The badge keeps its own words (data-i18n-skip): the artwork is English.
 * - `?store-banner=preview` shows it on this page view whatever the switches
 *   say (src/lib/storeBanner.ts, previewSwitches).
 */
import '../styles/store-banner.css';
import { storageGet, storageSet } from '../core/storage';
import { track } from '../core/track';
import { LANG, t } from '../i18n/runtime';
import {
  STORE_BANNER_SNOOZE_KEY,
  STORE_SWITCHES_CACHE_KEY,
  isInAppBrowser,
  parseStoreSwitches,
  previewSwitches,
  storeBadge,
  storeBannerFor,
  storeOsOf,
  storeUrlFor,
  type StoreSwitches,
} from '../../../src/lib/storeBanner';

type Deps = {
  /** The page under the banner moved (pinned scenes measure again). */
  onResize?: () => void;
  ua?: string;
  touch?: number;
  /** The switches, or null when there is no answer. */
  switches?: () => Promise<unknown>;
};

/**
 * What the page says about the Apple app, by the switch (content/store.ts):
 * every [data-ios="soon"] or [data-ios="live"] element is shown or hidden by
 * the ios flag. No answer from the server: the page stays as it was built.
 * A page built with the app in the App Store has no "soon" left: there is
 * nothing to choose, and turning the banner off never hides the store's link.
 */
export async function applyIosState(switches: () => Promise<unknown> = fetchSwitches): Promise<void> {
  if (!document.querySelector('[data-ios="soon"]')) return;
  const preview = previewSwitches(location.search);
  const raw = preview ? null : await switches();
  if (!preview && raw == null) return;
  const live = (preview ?? parseStoreSwitches(raw)).ios;
  document.querySelectorAll<HTMLElement>('[data-ios]').forEach((el) => { el.hidden = (el.dataset.ios === 'live') !== live; });
}

/** The public RPC, asked once per page view (the Apple copy reads it too). Null on any problem. */
let asked: Promise<unknown> | null = null;
export function fetchSwitches(): Promise<unknown> {
  return (asked ??= ask());
}
async function ask(): Promise<unknown> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/bw_store_banner`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: '{}',
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

const X = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** The room the <head> kept for the banner before the first paint (partials/head.html), if any. */
const ROOM = 'data-sbanner-room';
/** No banner after all: the room goes back (the one move left, only when the <head>'s guess was wrong). */
function giveRoomBack(onResize?: () => void) {
  const root = document.documentElement;
  if (!root.hasAttribute(ROOM)) return;
  const pad = () => parseFloat(getComputedStyle(document.body).paddingTop) || 0;
  const y = window.scrollY;
  const was = pad();
  root.removeAttribute(ROOM);
  if (!root.hasAttribute('data-sbanner')) root.style.removeProperty('--sb-h');
  // Scrolled (a landing on #try): the page above the screen got shorter, the scroll follows so nothing on screen moves.
  const gone = was - pad();
  if (y > 0 && gone > 0) window.scrollTo(0, Math.max(0, y - gone));
  onResize?.();
}

export async function initStoreBanner(deps: Deps = {}): Promise<void> {
  if (document.querySelector('[data-store-banner-slot]')) return;
  if (document.body.dataset.page === 'get') return giveRoomBack(deps.onResize);
  const ua = deps.ua ?? navigator.userAgent;
  const touch = deps.touch ?? navigator.maxTouchPoints ?? 0;
  // A computer, an in-app browser or a recent X never asks the server.
  if (!storeOsOf(ua, touch) || isInAppBrowser(ua)) return giveRoomBack(deps.onResize);
  const base = { ua, maxTouchPoints: touch, native: false, now: Date.now() };
  const preview = previewSwitches(location.search);
  const snoozed = () => (preview ? null : storageGet(STORE_BANNER_SNOOZE_KEY));
  if (!storeBannerFor({ ...base, switches: { android: true, ios: true } satisfies StoreSwitches, snoozedAt: snoozed() })) return giveRoomBack(deps.onResize);

  const answer = preview ? null : await (deps.switches ?? fetchSwitches)().catch(() => null);
  // Remembered for the next page: its <head> keeps the room from this answer.
  if (!preview && answer && typeof answer === 'object') storageSet(STORE_SWITCHES_CACHE_KEY, JSON.stringify(parseStoreSwitches(answer)));
  const switches = preview ?? parseStoreSwitches(answer);
  const os = storeBannerFor({ ...base, switches, snoozedAt: snoozed() });
  if (document.querySelector('[data-store-banner-slot]')) return;
  if (!os) return giveRoomBack(deps.onResize);

  const badge = storeBadge(os, LANG);
  const card = el('section', 'sbanner');
  card.dataset.storeBanner = os;
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', t('Get the BandWith app'));

  const close = el('button', 'sbanner__close');
  close.type = 'button';
  close.setAttribute('aria-label', t('Close'));
  close.innerHTML = X;

  const icon = el('img', 'sbanner__icon');
  icon.src = '/brand/app-icon-144.png';
  icon.width = 44;
  icon.height = 44;
  icon.alt = '';

  const text = el('p', 'sbanner__text');
  text.append(el('span', 'sbanner__name', 'BandWith'), el('span', 'sbanner__benefit', t('Your band, in your pocket.')), el('span', 'sbanner__official', t('Official app · Free')));

  const link = el('a', 'sbanner__badge');
  link.href = storeUrlFor(os, 'site');
  link.target = '_blank';
  link.rel = 'noopener';
  link.dataset.door = 'store_banner';
  link.setAttribute('data-i18n-skip', '');
  const img = el('img', '');
  img.src = badge.src;
  img.alt = badge.alt;
  img.width = badge.width;
  img.height = badge.height;
  link.append(img);

  card.append(close, icon, text, link);

  // In the page's flow, first thing in <body>: the page starts under it and
  // never sits beneath it. The fixed nav (and the strip behind it) moves down
  // by the part of the banner still on screen (--sb-h), so as the page
  // scrolls the banner goes up with it and the nav slides back to its place.
  const slot = el('div', 'sbanner-slot');
  slot.dataset.storeBannerSlot = '';
  const inner = el('div', 'sbanner-slot__in');
  inner.append(card);
  slot.append(inner);
  const root = document.documentElement;
  const onResize = deps.onResize ?? (() => {});
  let last = -1;
  const place = () => {
    const h = slot.isConnected ? Math.max(0, Math.round(slot.getBoundingClientRect().bottom)) : 0;
    if (h === last) return;
    last = h;
    root.style.setProperty('--sb-h', `${h}px`);
  };
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { place(); onResize(); });
  const onScroll = () => place();
  close.addEventListener('click', () => {
    storageSet(STORE_BANNER_SNOOZE_KEY, String(Date.now()));
    watch?.disconnect();
    window.removeEventListener('scroll', onScroll);
    slot.remove();
    root.removeAttribute('data-sbanner');
    root.style.removeProperty('--sb-h');
    onResize();
    track('store_banner_dismiss', { platform: os });
  });
  // The <head> kept the room: the card goes in already open and takes the
  // room over in the same task, so nothing on the page moves. Without a room
  // (no storage, or the guess said no), it opens as before: next frame, grid
  // rows 0fr → 1fr, pushing the page down smoothly.
  const roomKept = root.hasAttribute(ROOM);
  if (roomKept) slot.classList.add('is-open');
  document.body.prepend(slot);
  root.setAttribute('data-sbanner', os);
  root.removeAttribute(ROOM); // before measuring: with the room still there the card would sit below it
  place();
  watch?.observe(slot);
  window.addEventListener('scroll', onScroll, { passive: true });
  if (!roomKept) requestAnimationFrame(() => slot.classList.add('is-open'));
  onResize();
}
