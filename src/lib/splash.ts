/**
 * The app's side of the launch splash in index.html. The splash holds its still
 * logo until the app's first page is on screen, then its bar opens onto it:
 * - a page that only says "loading" keeps it closed (splashWait);
 * - the app lock holds it for as long as the check takes (splashHold), and
 *   moves the logo when it has choices to show (splashPark);
 * - anything native that shows over the page (Face ID, the fingerprint) waits
 *   for the still logo (whenSplashStill).
 * With no splash (the web, a sign-in link, or once it has gone) nothing here waits.
 */
const SAFETY_MS = 5000;

interface Splash {
  /** The logo is finished and stands still. */
  still: boolean;
  open(): void;
  loading(): void;
  hold(): void;
  release(): void;
  park(x: number, y: number, side: number): void;
}
type SplashWindow = Window & { __bwSplashGone?: boolean; __bwSplash?: Splash | null };
const splash = (): Splash | null => (typeof window === 'undefined' ? null : ((window as SplashWindow).__bwSplash ?? null));

export const splashGone = (): boolean => !splash();

/** Calls back once, when the splash has left the page. */
export function onSplashGone(cb: () => void): () => void {
  window.addEventListener('bw:splash-gone', cb, { once: true });
  return () => window.removeEventListener('bw:splash-gone', cb);
}

/** Resolves once the logo stands still (at once with no splash), at the latest after 5 s. */
export function whenSplashStill(): Promise<void> {
  if (!splash() || splash()?.still) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener('bw:splash-still', done);
      window.removeEventListener('bw:splash-gone', done);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, SAFETY_MS);
    window.addEventListener('bw:splash-still', done);
    window.addEventListener('bw:splash-gone', done);
  });
}

let waits = 0;
let mounted = false;
let looking = false;

/** Something to show, two frames in a row (painted by then): the splash may open. */
function look() {
  if (looking || !splash()) return;
  looking = true;
  const ready = () => mounted && waits === 0;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      looking = false;
      if (ready()) splash()?.open();
    }),
  );
}

/** The app is on the page. */
export function splashAppMounted(): void {
  mounted = true;
  look();
}

/** A page with nothing to show yet: the splash stays closed until the returned function is called. */
export function splashWait(): () => void {
  waits += 1;
  splash()?.loading();
  let over = false;
  return () => {
    if (over) return;
    over = true;
    waits -= 1;
    look();
  };
}

/** The app lock: the splash stays closed until the returned function is called. */
export function splashHold(): () => void {
  splash()?.hold();
  const ready = splashWait();
  return () => {
    splash()?.release();
    ready();
  };
}

/** Moves the held logo to this place on the page (its centre and side, in px). */
export function splashPark(place: { x: number; y: number; side: number }): void {
  splash()?.park(place.x, place.y, place.side);
}

export function resetSplashForTests(): void {
  waits = 0;
  mounted = false;
  looking = false;
}
