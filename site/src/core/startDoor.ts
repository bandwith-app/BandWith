/**
 * Where "Start free" leads, for the device in the visitor's hand: Google Play on an Android phone or tablet, the
 * App Store on an iPhone or iPad while `store_banner_ios` is on (the browser if it is turned off), the web app's sign-up
 * anywhere else, an Android without Google Play included.
 *
 * - The page is built with the web sign-up on every button, so it works without scripts; this changes the address
 *   and nothing else: nobody is sent anywhere without a tap. Plain https links, in the same tab: Facebook's and
 *   Instagram's browsers follow them to the store, or show its page.
 * - partials/head.html decides the same before the first paint (<html data-store>), so the quiet "or use it in your
 *   browser" under the buttons is there from the start and nothing moves (test/start-door.test.ts keeps the two in
 *   step). The Apple switch comes from the server (ui/storeBanner.ts): its answer has the last word.
 * - A store link has no `src`: data-spot keeps the button's spot for platform_click (core/track.ts).
 */
import { appStoreUrlFrom, STORE_SWITCHES_CACHE_KEY, STORE_SWITCHES_GUESS, parseStoreSwitches, previewSwitches, storeOsOf } from '../../../src/lib/storeBanner';
import { playUrlFrom, signupUrl, type SignupSpot } from '../content/site';
import { fetchSwitches } from '../ui/storeBanner';
import type { Door } from './device';
import { storageGet, storageSet } from './storage';

/** Amazon's tablets (Silk, "KF…" models) and TVs, and Huawei's phones made without Google's services ("GMSCore" says they have them). */
export const hasPlay = (ua: string): boolean =>
  !/\bSilk\/|\bKF[A-Z]{2,}|\bAFT[A-Z]/.test(ua) && (!/HuaweiBrowser|HMSCore|HarmonyOS/.test(ua) || /GMSCore/.test(ua));

export function startDoorOf(ua: string, maxTouchPoints: number, ios: boolean): Door {
  const os = storeOsOf(ua, maxTouchPoints);
  if (os === 'android') return hasPlay(ua) ? 'android' : 'web';
  return os === 'ios' && ios ? 'ios' : 'web';
}

/** The address of a sign-up button at this door. */
export function startHref(spot: SignupSpot, door: Door): string {
  if (door === 'android') return playUrlFrom('start_button', spot);
  return door === 'ios' ? appStoreUrlFrom(spot) : signupUrl(spot);
}

/** The door this page view goes by: the root says it (partials/head.html, then the server's answer). */
export const startDoor = (): Door => (document.documentElement.dataset.store as Door | undefined) ?? 'web';

/** One button: its own sign-up address, dressed for the door. Anything that is not a sign-up stays as it is. */
export function setStart(a: HTMLAnchorElement, href: string) {
  const spot = /[?&]start=signup&src=([\w-]+)$/.exec(href)?.[1] as SignupSpot | undefined, door = startDoor();
  if (!spot || door === 'web') {
    a.setAttribute('href', href);
    delete a.dataset.signup;
    delete a.dataset.spot;
    return;
  }
  a.setAttribute('href', startHref(spot, door));
  a.dataset.signup = href;
  a.dataset.spot = spot;
}

/** Every "Start free" of the page. Not the quiet "in your browser" links, nor the Get page's doors: those say where they go. */
export function dressStarts(root: ParentNode = document) {
  root.querySelectorAll<HTMLAnchorElement>('a[data-web-cta], a[data-web-door], a[data-rp-go]').forEach((a) => setStart(a, a.dataset.signup ?? a.getAttribute('href')!));
}

type Deps = { ua?: string; touch?: number; switches?: () => Promise<unknown> };

export async function initStartDoor(deps: Deps = {}): Promise<void> {
  const ua = deps.ua ?? navigator.userAgent, touch = deps.touch ?? navigator.maxTouchPoints ?? 0;
  const go = (ios: boolean) => {
    const door = startDoorOf(ua, touch, ios);
    if (door === 'web') delete document.documentElement.dataset.store;
    else document.documentElement.dataset.store = door;
    dressStarts();
  };
  const preview = previewSwitches(location.search);
  go((preview ?? lastSwitches()).ios);
  if (preview || storeOsOf(ua, touch) !== 'ios') return;
  const raw = await (deps.switches ?? fetchSwitches)().catch(() => null);
  if (raw == null) return;
  const said = parseStoreSwitches(raw);
  storageSet(STORE_SWITCHES_CACHE_KEY, JSON.stringify(said));
  go(said.ios);
}

/** The last answer this browser saw, or the production default. */
function lastSwitches() {
  try {
    const s: unknown = JSON.parse(storageGet(STORE_SWITCHES_CACHE_KEY) ?? 'null');
    if (s && typeof s === 'object') return parseStoreSwitches(s);
  } catch { /* not ours: the default */ }
  return STORE_SWITCHES_GUESS;
}
