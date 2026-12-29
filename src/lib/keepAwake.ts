import { useEffect } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Keep awake: while BandWith is open in front, no device goes to sleep
 * (owner, Dec 26), on every page; the app in the background never holds it.
 *
 * Two things, kept apart: `keepAppAwake` holds the screen for the whole app,
 * and `useKeepAwake` / `holdKeepAwake` count who is played or read from (Live,
 * the song reader, a recording): what waits for the end of the music asks
 * `isKeptAwake`, never whether the screen is on.
 */

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}
let wakeLock: WakeLockSentinelLike | null = null;
let wantAwake = false;
let visibilityHooked = false;

function nativeKeepAwake(): { postMessage: (v: unknown) => void } | null {
  if (typeof window === 'undefined') return null;
  const handler = (window as unknown as {
    webkit?: { messageHandlers?: { bwKeepAwake?: { postMessage: (v: unknown) => void } } };
  }).webkit?.messageHandlers?.bwKeepAwake;
  return handler ?? null;
}

/**
 * Android shell: the app's BwKeepAwake plugin sets FLAG_KEEP_SCREEN_ON on the
 * window (android/app/src/main/java/com/bandwith/app/KeepAwakePlugin.java);
 * Android's WebView has no Screen Wake Lock API.
 */
type AndroidKeepAwakePlugin = { set(options: { on: boolean }): Promise<void> };
let androidPlugin: AndroidKeepAwakePlugin | null = null;
// Registered on first use, on Android only.
const AndroidKeepAwake = {
  set: (options: { on: boolean }) => (androidPlugin ??= registerPlugin<AndroidKeepAwakePlugin>('BwKeepAwake')).set(options),
};
const isAndroidShell = () => {
  try {
    return Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
};
// A reloaded page starts with the screen allowed to sleep, like the iOS shell
// does on ready; mounted users of useKeepAwake restate it.
if (typeof window !== 'undefined' && isAndroidShell()) void AndroidKeepAwake.set({ on: false }).catch(() => {});

async function requestWebWakeLock() {
  try {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } })
      .wakeLock;
    if (!wl || wakeLock || document.visibilityState !== 'visible') return;
    wakeLock = await wl.request('screen');
    if (!wantAwake) {
      void wakeLock.release().catch(() => {});
      wakeLock = null;
      return;
    }
    // The system may take it back on its own (low battery): the next touch asks again.
    const mine = wakeLock;
    mine.addEventListener?.('release', () => {
      if (wakeLock === mine) wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

/** Tells the platform: the screen may sleep or must stay on. */
function applyKeepAwake(on: boolean): void {
  const native = nativeKeepAwake();
  if (native) {
    try {
      native.postMessage(on);
    } catch {
      /* shell without the handler */
    }
    return;
  }
  if (isAndroidShell()) {
    void AndroidKeepAwake.set({ on }).catch(() => {});
    return;
  }
  if (on) {
    void requestWebWakeLock();
  } else if (wakeLock) {
    const lock = wakeLock;
    wakeLock = null;
    void lock.release().catch(() => {});
  }
}

/**
 * The app in the background never keeps the screen on; back in front, it
 * takes it back if something still wants it (the browser also drops its
 * lock when the page is hidden).
 */
function hookVisibility(): void {
  if (visibilityHooked) return;
  visibilityHooked = true;
  document.addEventListener('visibilitychange', () => {
    if (!wantAwake) return;
    if (document.visibilityState === 'visible') {
      wakeLock = null;
      applyKeepAwake(true);
    } else {
      applyKeepAwake(false);
    }
  });
  // Some browsers give the lock only after a touch, or take it back: every touch without one asks again.
  const again = () => {
    if (wantAwake && !wakeLock && !nativeKeepAwake() && !isAndroidShell()) void requestWebWakeLock();
  };
  document.addEventListener('pointerdown', again, { passive: true });
  document.addEventListener('keydown', again);
}

/**
 * Keeps the screen on (or lets it sleep again). Native iOS: the shell's
 * `bwKeepAwake` handler toggles the idle timer. Android: the BwKeepAwake
 * plugin keeps the window on. Elsewhere: the Screen Wake Lock API when the
 * browser has it.
 */
function setKeepAwake(on: boolean): void {
  if (typeof document === 'undefined') return;
  wantAwake = on;
  const root = document.documentElement;
  if (on) root.dataset.bwKeepAwake = '1';
  else delete root.dataset.bwKeepAwake;
  if (on) hookVisibility();
  // In the background it waits for the app to come back to the front.
  if (on && document.visibilityState === 'hidden') return;
  applyKeepAwake(on);
}

let appAwake = false;
let keepAwakeUsers = 0;
/** The whole app: the screen stays on while it is in front, on every page. Returns what lets it go. */
export function keepAppAwake(): () => void {
  appAwake = true;
  setKeepAwake(true);
  return () => {
    appAwake = false;
    if (!keepAwakeUsers) setKeepAwake(false);
  };
}
const atRest = new Set<() => void>();
const awakeListeners = new Set<() => void>();
/** Told when somebody starts or stops being played or read from. */
export function onAwakeChange(l: () => void): () => void {
  awakeListeners.add(l);
  return () => void awakeListeners.delete(l);
}
/** Someone is being played or read from: Live, a recording, a song's page. Nothing is taken off the device now. */
export const isKeptAwake = (): boolean => keepAwakeUsers > 0;
/** When the last of them has let go; at once when nobody holds it. */
export const awakeEnds = (): Promise<void> => (keepAwakeUsers ? new Promise((done) => void atRest.add(done)) : Promise.resolve());

/**
 * Keeps the screen on until the returned release is called (outside React:
 * the audio player while it plays). Counted with `useKeepAwake`'s users.
 */
export function holdKeepAwake(): () => void {
  keepAwakeUsers += 1;
  if (keepAwakeUsers === 1 && !appAwake) setKeepAwake(true);
  awakeListeners.forEach((l) => l());
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    keepAwakeUsers = Math.max(0, keepAwakeUsers - 1);
    awakeListeners.forEach((l) => l());
    if (keepAwakeUsers > 0) return;
    if (!appAwake) setKeepAwake(false);
    atRest.forEach((done) => done());
    atRest.clear();
  };
}

/** Keeps the screen on while `active` and the component is mounted. */
export function useKeepAwake(active = true): void {
  useEffect(() => {
    if (!active) return;
    return holdKeepAwake();
  }, [active]);
}
