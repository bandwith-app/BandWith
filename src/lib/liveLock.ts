/**
 * The lock in Live. While Live is on screen the device never sleeps, so after a minute without a touch Live locks
 * by itself: Live, its setlist and the repertoire (to read and play) stay open, everything else asks for the
 * device's own unlock (lib/appLock.ts). The state is kept on the device, so closing the app or a reload is no way
 * round it. Phones and tablets only: a computer or a browser has no check a page can trust, and a device with no
 * code set has nothing to ask.
 *
 * What is out of reach while locked is decided by lib/liveLockWall.ts, what the screens show by
 * app/components/livelock/.
 */
import { useSyncExternalStore } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { accountEpoch, onDeviceAccountChange } from '@/lib/deviceAccount';
import { isGigOver, runsLate } from '@/lib/gigTiming';
import { authenticateDevice, getDeviceAuthInfo, type DeviceAuthResult } from '@/lib/appLock';

export const LOCK_AFTER_MS = 60_000;
/** Untouched this long, the night has gone: Live doesn't come back by itself. */
export const NIGHT_GONE_AFTER_MS = 6 * 3_600_000;
const KEY = 'bw-live-lock-v1';
const OFFER_KEY = 'bw-live-lock-offer-v1';

/** The Live that is (or was, when the app closed) on screen. */
export interface LivePlace {
  eventId: string;
  date?: string;
  /** The night's written times, to tell later whether it is over. */
  start?: string | null;
  end?: string | null;
  /** The gig's band, whose clock says when it is over. */
  gigBandId?: string | null;
  bandId?: string | null;
  bandName?: string | null;
  userId?: string | null;
}
interface Kept extends LivePlace {
  /** The last touch (ms). */
  at: number;
  locked: boolean;
}
export interface LockState {
  locked: boolean;
  /** "BandWith is locked" is up: something beyond Live was asked for. */
  asked: boolean;
  /** The repertoire, to read, is up. */
  repertoire: boolean;
  place: LivePlace | null;
  /** That night still belongs to now: Live may come back, by itself or by "Back to Live". */
  current: boolean;
  /** The band counts in or plays in Live, and the song that is on: said in the repertoire. */
  playing: boolean;
  songNow: string | null;
}

/** Development builds (the E2E suite) can stand in for the device; released builds never read it. */
interface FakeDevice {
  platform?: 'ios' | 'android';
  canCheck?: boolean;
  result?: DeviceAuthResult;
  idleMs?: number;
  asked?: number;
}
const fake = (): FakeDevice | undefined =>
  import.meta.env.DEV && typeof window !== 'undefined' ? (window as unknown as { __bwLockDevice?: FakeDevice }).__bwLockDevice : undefined;

// The demo (dev builds only) is a page, not a phone. Read here, so nothing of the server comes with this module.
const demo = () => import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === 'true';
export const liveLockSupported = (): boolean => !!fake() || (Capacitor.isNativePlatform() && !demo());
export const liveLockPlatform = (): 'ios' | 'android' => fake()?.platform ?? (Capacitor.getPlatform() === 'android' ? 'android' : 'ios');
const idleMs = () => fake()?.idleMs ?? LOCK_AFTER_MS;

/** A code, a fingerprint or a face is set: only then is there something to ask. */
export const deviceCanCheck = async (): Promise<boolean> => {
  const f = fake();
  if (f) return f.canCheck !== false;
  return (await getDeviceAuthInfo()).canCheck;
};

const read = (): Kept | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as Kept | null;
    return v && typeof v.eventId === 'string' ? v : null;
  } catch {
    return null;
  }
};
const write = () => {
  try {
    if (kept) localStorage.setItem(KEY, JSON.stringify(kept));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the lock holds for this run only */
  }
};

let kept: Kept | null = null;
let asked = false;
let repertoire = false;
/** Live screens on now. */
let live = 0;
/** This device has something to ask (checked when Live opens). */
let armed = false;
let pending: (() => unknown) | null = null;
/** Links tapped while locked: kept for a day at most, and only for the account that got them. */
const LINK_KEPT_MS = 24 * 3_600_000;
const links = new Map<string, { go: () => unknown; at: number; signIn: boolean }>();
/** A sign-in link first, and waited for: the rest opens with it done, or not at all if it brought another account. */
const openLinks = async () => {
  const all = [...links.values()].filter((l) => Date.now() - l.at < LINK_KEPT_MS).sort((a, b) => Number(b.signIn) - Number(a.signIn));
  links.clear();
  const asked = accountEpoch();
  for (const l of all) {
    if (accountEpoch() !== asked) return;
    try {
      const done = l.go();
      if (done instanceof Promise) await done;
    } catch {
      /* one link must not stop the next */
    }
  }
};
/** This device has nothing to ask after all: no lock, and nothing left waiting for one. */
const noLock = () => releaseLiveLock();
/** Out of the lock some other way than Live's own unlock (the app's lock proved who it is): the same door. */
export function releaseLiveLock(): void {
  clearLiveLock();
  void openLinks();
}
/** Asked for and not found: deleted, called off, or no longer mine. */
let gone = false;
let authenticating = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let playing = false;
let songNow: string | null = null;
/** The repertoire's say: somebody is typing or touching there, so it stays. */
let inUse: (() => boolean) | null = null;
let state: LockState = { locked: false, asked: false, repertoire: false, place: null, current: false, playing: false, songNow: null };
const listeners = new Set<() => void>();

/** The app's own "a gig is over" (Live stays through a night running late), and the last touch. */
const nightIsNow = (k: Kept, now = new Date()): boolean => {
  if (now.getTime() - k.at >= NIGHT_GONE_AFTER_MS) return false;
  const night = { date: k.date, start: k.start, end: k.end, band: k.gigBandId ?? null };
  return !isGigOver(night, now) || runsLate(night, now);
};

const tell = () => {
  const locked = !!kept?.locked && liveLockSupported();
  state = { locked, asked: locked && asked, repertoire: locked && repertoire, place: kept, current: !!kept && !gone && (live > 0 || nightIsNow(kept)), playing, songNow };
  listeners.forEach((l) => l());
  showOverLockScreen();
};

/**
 * Android: Live may stand over the phone's own lock screen, only while BandWith is locked (the switch is in
 * LiveLockPlugin.java; off, the call does nothing).
 */
let plugin: { setShowWhenLocked(o: { on: boolean }): Promise<unknown> } | null = null;
let over = false;
const showOverLockScreen = () => {
  const on = state.locked && live > 0 && !authenticating;
  if (on === over) return;
  over = on;
  try {
    if (fake() || Capacitor.getPlatform() !== 'android') return;
    plugin ??= registerPlugin<NonNullable<typeof plugin>>('BwLiveLock');
    void plugin.setShowWhenLocked({ on }).catch(() => {});
  } catch {
    /* an older shell: the lock screen of the phone stays in front */
  }
};

/** Away for a minute (or the clock went back): lock. */
const lockIfIdle = () => {
  if (!kept || kept.locked || !armed || live === 0) return;
  const idle = Date.now() - kept.at;
  if (idle >= idleMs() || idle < -5_000) lockNow();
};
const wait = () => {
  clearTimeout(timer);
  if (!kept || kept.locked || !armed || live === 0) return;
  timer = setTimeout(() => {
    lockIfIdle();
    wait();
  }, Math.max(250, kept.at + idleMs() - Date.now()));
};

export function lockNow(): void {
  if (!kept || !liveLockSupported()) return;
  clearTimeout(timer);
  kept.locked = true;
  write();
  tell();
}

/** A touch. The first one after a minute away finds the app locked. Locked, it still says the night goes on. */
export function liveTouched(): void {
  if (!kept || live === 0) return;
  lockIfIdle();
  kept.at = Date.now();
  write();
  wait();
}

/** Live is on screen. Returns what says it has closed. */
export function enterLive(place: LivePlace): () => void {
  if (!liveLockSupported()) return () => {};
  live += 1;
  gone = false;
  kept = { ...place, at: kept?.locked ? kept.at : Date.now(), locked: !!kept?.locked };
  write();
  tell();
  void deviceCanCheck().then((can) => {
    armed = can;
    if (!can) return noLock();
    wait();
  });
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    live = Math.max(0, live - 1);
    if (live === 0) {
      // (Not at the next entry: Live's screen says what is on before this hears it is there.)
      playing = false;
      songNow = null;
      // Closed by the app itself after a minute away: it locks all the same.
      if (kept && !kept.locked && armed && Date.now() - kept.at >= idleMs()) kept.locked = true;
      if (!kept?.locked) kept = null;
      clearTimeout(timer);
      write();
    }
    tell();
  };
}

export const isLiveLocked = (): boolean => !!kept?.locked && liveLockSupported();

/**
 * The door to everything beyond Live, its setlist and the repertoire. Locked: "BandWith is locked" comes up,
 * `proceed` waits for the unlock, and true says to stop here.
 */
export function lockGate(proceed?: () => unknown, link?: string, signIn = false): boolean {
  lockIfIdle();
  if (!isLiveLocked()) return false;
  if (link && proceed) links.set(link, { go: proceed, at: Date.now(), signIn });
  pending = link ? null : (proceed ?? null);
  asked = true;
  tell();
  return true;
}

/**
 * What Live says the band is doing. When it starts to count or play, what covers Live goes, by itself; not while the
 * device is being asked for its unlock, nor from a repertoire in somebody's hands, which says so instead.
 */
export function bandNow(moving: boolean, song: string | null): void {
  const started = moving && !playing;
  if (moving === playing && song === songNow) return;
  playing = moving;
  songNow = song;
  if (started && !authenticating && (asked || repertoire)) {
    if (repertoire && inUse?.()) asked = false;
    else return backToLive();
  }
  tell();
}
export function holdRepertoire(busy: () => boolean): () => void {
  inUse = busy;
  return () => {
    if (inUse === busy) inUse = null;
  };
}

/** The Live on screen is of another date, or its times were changed. Not a touch. */
export function placeMoved(place: LivePlace): void {
  if (!kept || live === 0 || kept.eventId !== place.eventId) return;
  const next = { ...kept, ...place };
  if (JSON.stringify(next) === JSON.stringify(kept)) return;
  kept = next;
  write();
  tell();
}

/** Live was asked for and did not come: only the unlock is left to offer. */
export function placeGone(): void {
  if (gone) return;
  gone = true;
  tell();
}

export function openLockedRepertoire(): void {
  repertoire = true;
  tell();
}
export function closeLockedRepertoire(): void {
  repertoire = false;
  tell();
}
/** The repertoire is the band's members': somebody playing one gig as a sub has the gig, not the whole of it. */
export const bandForRepertoire = (bandId: string | null | undefined, myBands: { id: string }[]): string | undefined =>
  myBands.some((b) => b.id === bandId) ? (bandId as string) : undefined;

/** Back from "BandWith is locked" to what it came over (the repertoire): one step, never more. */
export function dismissAsk(): void {
  asked = false;
  pending = null;
  tell();
}
/** Back to Live, the lock as it was; what was asked for is dropped. */
export function backToLive(): void {
  asked = false;
  repertoire = false;
  pending = null;
  tell();
}

export function clearLiveLock(): void {
  clearTimeout(timer);
  kept = null;
  asked = false;
  repertoire = false;
  pending = null;
  write();
  tell();
}

const opened = () => {
  // Nothing to go back to and nothing asked for: Home, not what was tried behind the lock.
  const go = pending ?? (state.current ? null : goHome);
  if (live > 0 && kept) {
    kept = { ...kept, locked: false, at: Date.now() };
    asked = false;
    repertoire = false;
    pending = null;
    write();
    tell();
    wait();
  } else clearLiveLock();
  go?.();
  void openLinks();
};

const goHome = () => void window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } }));

/** The device's own unlock. 'failed' is the only answer the lock screen has something to say about. */
export async function unlockLive(reason: string, labels: { cancel: string; title: string }): Promise<DeviceAuthResult> {
  if (authenticating) return 'cancelled';
  authenticating = true;
  // Android: the phone's own lock screen comes back first, or its prompt would sit behind it.
  showOverLockScreen();
  try {
    const f = fake();
    if (f) f.asked = (f.asked ?? 0) + 1;
    let result = f ? (f.result ?? 'ok') : await authenticateDevice(reason, labels);
    // The code was taken off the device meanwhile (which asked for it): nothing to ask any more.
    if (result !== 'ok' && !(await deviceCanCheck())) result = 'ok';
    if (result === 'ok') opened();
    return result;
  } finally {
    authenticating = false;
    showOverLockScreen();
  }
}

/** The one-time row in Live about the rest of the device. */
export const lockOfferSeen = (): boolean => {
  try {
    return localStorage.getItem(OFFER_KEY) === '1';
  } catch {
    return true;
  }
};
export const sawLockOffer = (): void => {
  try {
    localStorage.setItem(OFFER_KEY, '1');
  } catch {
    /* storage blocked: said again next time */
  }
  tell();
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => state;
export const useLiveLock = (): LockState => useSyncExternalStore(subscribe, snapshot, snapshot);
export const useLiveLocked = (): boolean => useSyncExternalStore(subscribe, () => state.locked, () => false);
export const useLockOfferDue = (): boolean => useSyncExternalStore(subscribe, () => liveLockSupported() && !lockOfferSeen(), () => false);

/**
 * The app starts: what was on screen when it closed. Live left open is locked, however soon it is back (the app
 * closed by somebody else is no way round).
 */
export function restoreLiveLock(): void {
  clearTimeout(timer);
  live = 0;
  armed = false;
  asked = false;
  repertoire = false;
  pending = null;
  over = false;
  gone = false;
  kept = liveLockSupported() ? read() : null;
  if (kept) {
    kept.locked = true;
    write();
  }
  tell();
  if (kept) {
    void deviceCanCheck().then((can) => {
      armed = can;
      if (!can) noLock();
    });
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => liveTouched(), { capture: true, passive: true });
  // Typing counts while writing in a field (the keyboard is no touch for the page); a pedal is not a touch.
  document.addEventListener(
    'keydown',
    (e) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) liveTouched();
    },
    { capture: true, passive: true },
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    lockIfIdle();
    wait();
    // Hours may have gone by with the lock on.
    if (kept?.locked) tell();
  });
  restoreLiveLock();
}

// Signed out, or the session ended: nothing is left to protect, and the next sign-in is not met by a lock.
onDeviceAccountChange((next, before) => {
  if (before !== undefined) links.clear();
  if (!next) clearLiveLock();
});
