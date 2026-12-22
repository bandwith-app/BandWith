import { Capacitor } from '@capacitor/core';

/**
 * A browser tab opened before a web release still runs the old build. The
 * first time it opens a part of the app it has not loaded yet (signing in →
 * AuthenticatedApp), the old file names are gone from the server (404) and
 * Vite's loader fails with "Unable to preload CSS for …" or "Failed to fetch
 * dynamically imported module": people got "Something went wrong" and the
 * owner's counter an app error (client_errors id 2, 2026-12-05).
 *
 * One reload brings the new build, so it is done here, once. Failing again
 * within a minute is a real fault: it shows and is reported as before. Never
 * offline, and never in the native apps, which carry their files inside.
 */
export const STALE_RELOAD_KEY = 'bw_stale_build_reload_at';
const RETRY_AFTER_MS = 60_000;
/**
 * Still here this long after asking to reload: it was refused ("Leave site?" →
 * Cancel, a form with changes). The app goes on, so its errors count again.
 */
export const RELOAD_REFUSED_AFTER_MS = 10_000;
/**
 * A page being left (a link, a second refresh) cancels what it was loading, and
 * that fails the same way; reloading stopped the page the person had asked for
 * (CI 2026-12-22). Most are gone within this time; one that said it is leaving
 * (beforeunload, not on iPhone) gets as long as a slow answer may take.
 */
export const LEAVING_WAIT_MS = 400;
export const LEAVING_SLOWLY_MS = 10_000;

let reloading = false;
/** The screens waiting for the reload: they show their error if it is given up. */
const held = new Set<() => void>();
/** The loader's own error, which names the file: the one to show and report if the page stays. */
let missing: unknown;

const giveUp = () => {
  reloading = false;
  held.forEach((fail) => fail());
  held.clear();
};

/** True once the page is reloading onto the new build: nothing to show or report meanwhile. */
export function isReloadingForNewBuild(): boolean {
  return reloading;
}

/**
 * For React.lazy: a part of the app whose file failed while the page reloads
 * keeps "loading" until the reload takes the page away. Vite's loader, told
 * not to throw, gives `undefined` instead of the file, and React.lazy broke on
 * it ("i is not an Object. (evaluating '"default"in i')", CI 2026-12-10: a
 * reload had cancelled AuthenticatedApp while it was loading). Without a reload
 * under way the result, or the error, goes through untouched.
 */
export async function loadOrWaitForReload<T>(load: () => Promise<T>): Promise<T> {
  const untilReload = (err: unknown) => new Promise<never>((_, fail) => { held.add(() => fail(missing ?? err)); });
  try {
    const part = await load();
    return part === undefined && reloading ? await untilReload(new Error('A file of the app did not load')) : part;
  } catch (err) {
    // `.then((m) => ({ default: m.X }))` fails on that `undefined` before we see it.
    if (reloading) return untilReload(err);
    throw err;
  }
}

interface Options {
  reload?: () => void;
  now?: () => number;
  native?: boolean;
}

/** At app start (web). Returns a stop (tests). */
export function installStaleBuildReload(opts: Options = {}): () => void {
  if (typeof window === 'undefined') return () => {};
  if (opts.native ?? Capacitor.isNativePlatform()) return () => {};
  const reload = opts.reload ?? (() => window.location.reload());
  const now = opts.now ?? Date.now;
  let refused: ReturnType<typeof setTimeout> | undefined;
  let asked: ReturnType<typeof setTimeout> | undefined;
  let leavingSince: number | null = null;

  const unmark = () => {
    try {
      sessionStorage.removeItem(STALE_RELOAD_KEY);
    } catch {
      /* no storage: nothing was written */
    }
  };
  const goNow = () => {
    asked = undefined;
    // The signal went meanwhile: it was that, not a release. No reload, and what waited for it shows its error.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      unmark();
      giveUp();
      return;
    }
    try {
      sessionStorage.setItem(STALE_RELOAD_KEY, String(now())); // onLeave took it off, and the page came back
    } catch {
      /* written a moment ago */
    }
    reload();
    // The mark stays: the question is not asked again within the minute.
    refused = setTimeout(giveUp, RELOAD_REFUSED_AFTER_MS);
  };
  const askIn = (ms: number) => {
    clearTimeout(asked);
    asked = setTimeout(goNow, ms);
  };

  const onPreloadError = (event: Event) => {
    // The CSS and then the JS of the same part: one reload is enough.
    if (reloading) {
      event.preventDefault();
      return;
    }
    // Offline the file is missing for lack of signal, not a release: a reload
    // would only show the browser's offline page.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(STALE_RELOAD_KEY)) || 0;
    } catch {
      return; // no storage, no guard against a loop: let the error show
    }
    if (last && now() - last < RETRY_AFTER_MS) return;
    try {
      sessionStorage.setItem(STALE_RELOAD_KEY, String(now()));
    } catch {
      return;
    }
    reloading = true;
    missing = (event as Event & { payload?: unknown }).payload;
    event.preventDefault();
    askIn(leavingSince === null ? LEAVING_WAIT_MS : Math.min(LEAVING_SLOWLY_MS, Math.max(LEAVING_WAIT_MS, leavingSince + LEAVING_SLOWLY_MS - now())));
  };
  // A mail link or a refused "Leave site?" says it too, and stays: it only waits longer.
  const onLeaving = () => {
    leavingSince = now();
    // The file failed first, then the person left: the same wait.
    if (asked !== undefined) askIn(LEAVING_SLOWLY_MS);
  };
  // It was being left, not old: a real release right after still gets its reload.
  const onLeave = () => {
    if (asked !== undefined) unmark();
  };

  // Told not to throw, the loader gives `undefined` instead of the file. Ours
  // wait (loadOrWaitForReload); a library's own lazy part can't, and breaks on
  // it ("undefined is not an object (evaluating 'new e.AppWeb')": the web part
  // of @capacitor/app cut by a reload, e2e sign-out 2026-12-21). Every
  // Capacitor plugin loads its web part this way, so one guard for them all:
  // the page is already on its way out, not an error.
  const onRejection = (event: Event) => {
    if (reloading) event.preventDefault();
  };

  window.addEventListener('vite:preloadError', onPreloadError);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('beforeunload', onLeaving);
  window.addEventListener('pagehide', onLeave);
  return () => {
    window.removeEventListener('vite:preloadError', onPreloadError);
    window.removeEventListener('unhandledrejection', onRejection);
    window.removeEventListener('beforeunload', onLeaving);
    window.removeEventListener('pagehide', onLeave);
    clearTimeout(asked);
    clearTimeout(refused);
    reloading = false;
    held.clear();
  };
}
