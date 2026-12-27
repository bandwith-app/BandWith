import { Capacitor, registerPlugin } from '@capacitor/core';
import { splashGone } from './splash';

/**
 * The colour behind the web view, Android app only.
 *
 * With a System WebView older than 140, Capacitor's SystemBars does not let
 * the page draw under the status bar and the camera cutout: it pads the web
 * view instead, and that padding showed the window's white. Over Stage mode's
 * black (and in its full screen, where the bars are hidden but the cutout
 * stays) that was a white band at the top. Here the padding takes the colour
 * at the top of the page, through the app's BwBackdrop plugin
 * (android/…/BackdropPlugin.java). Newer WebViews draw under the bars and the
 * padding is never seen. iOS and the web draw under the bars: nothing to do.
 */
const Backdrop = registerPlugin<{ set(options: { color: string }): Promise<void>; scrim(): Promise<void> }>('BwBackdrop');

/** The launch splash's black (index.html): the bands around the page keep it for as long as it is up. */
const SPLASH = '#050505';

/** The elements under the top of the page, topmost first (document.elementsFromPoint). */
type ElementsAtTop = () => Element[];

const atTop: ElementsAtTop = () =>
  typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(Math.round(window.innerWidth / 2), 1) : [];

const hex = (rgb: string): string | null => {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)/.exec(rgb);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  if (!(alpha >= 0.5)) return null;
  return '#' + [m[1], m[2], m[3]].map((c) => Number(c).toString(16).padStart(2, '0')).join('');
};

/**
 * The first solid background under the top of the page, as #rrggbb. A see-
 * through layer on top (a sheet's scrim) is looked through, to the surface
 * under it.
 */
export function topSurfaceColor(find: ElementsAtTop = atTop): string | null {
  for (const el of find()) {
    const c = hex(getComputedStyle(el).backgroundColor);
    if (c) return c;
  }
  return hex(getComputedStyle(document.body).backgroundColor) ?? hex(getComputedStyle(document.documentElement).backgroundColor);
}

let last: string | null = null;
let frame = 0;
let settle = 0;
/** A page sliding in, or a header folding as the page scrolls: over by then. */
export const SETTLE_MS = 500;

/**
 * Matches the backdrop to the top of the page, after the next paint (a layer
 * that just opened is on screen by then). Called whenever the system bars'
 * tone changes and when Stage mode enters or leaves full screen. Read once
 * more when what moved has come to rest: a gig sliding in left its colour one
 * page behind, gray over the gig and the gig's over the gray after it.
 */
export function syncAndroidBackdrop(find: ElementsAtTop = atTop): void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  if (typeof requestAnimationFrame !== 'function') return;
  read(find);
  window.clearTimeout(settle);
  settle = window.setTimeout(() => read(find), SETTLE_MS);
}

function read(find: ElementsAtTop): void {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      const color = splashGone() ? topSurfaceColor(find) : SPLASH;
      if (!color || color === last) return;
      last = color;
      // Apps built before the plugin don't have it: the band stays as it was.
      void Backdrop.set({ color }).catch(() => {
        last = null;
      });
    });
  });
}

/**
 * The launch splash (index.html, #050505) covers the page while the app
 * boots, and the first sync (the theme's) can run under it: the strip stayed
 * black over a light Home (release checklist P10). Sync again once it is gone
 * (index.html dispatches 'bw:splash-gone' after removing it).
 */
export function resyncBackdropAfterSplash(find: ElementsAtTop = atTop): void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || typeof window === 'undefined') return;
  if ((window as { __bwSplashGone?: boolean }).__bwSplashGone) syncAndroidBackdrop(find);
  else window.addEventListener('bw:splash-gone', () => syncAndroidBackdrop(find), { once: true });
}

/**
 * Android puts a light veil behind the three navigation buttons. Over the black
 * launch splash it was a gray band, so the app starts without it
 * (LaunchScreen.java) and asks for it back here, once the splash is gone.
 */
export function navigationScrimBack(): void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  // Apps built before it have the veil from the start.
  void Backdrop.scrim().catch(() => {});
}

export function resetAndroidBackdropForTests(): void {
  last = null;
  cancelAnimationFrame(frame);
  window.clearTimeout(settle);
}
