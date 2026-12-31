/**
 * Quiet Live, the device's side (what "in Live or playing" means is in liveMode.ts).
 *
 * What each system lets an app do:
 * - Android: with "Do Not Disturb access" (granted once by the person) the app's own Do Not Disturb
 *   rule goes on when Live opens and off when it closes (QuietLive.java). Its own rule: the person's
 *   settings are never touched. Alarms still ring. Android 7 to 9 have one Do Not Disturb for everybody:
 *   when the person's own is on it stays, and the row says that it decides.
 * - iPhone and iPad: no app can turn on a Focus or refuse a call, nor see whether one is on
 *   without an entitlement for messaging apps. The app asks that alerts don't take its sound
 *   (AudioOutputPlugin.swift); the person makes a Focus for BandWith once, by hand
 *   (their Do Not Disturb, also their nights', is never changed).
 * - A browser: nothing. The person turns it on.
 *
 * So only Android ever says that this device is quiet, and only when the system confirms it.
 */
import { lockGate } from '@/lib/liveLock';
import { useSyncExternalStore } from 'react';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { appleSystem, setQuietAudio, type AudioOutput } from './audioOutput';
import { liveRests, onQuietChange, setLiveRests, soundNow } from './liveMode';
import { onStageSong } from './stageSong';
import { onStageChange, onStageNow } from './onStage';
import { onDeviceAccountLeaves } from './deviceAccount';
import { t } from './i18n';

/** What the Android rule says about itself. */
interface NativeState {
  /** The device has Do Not Disturb access at all (some small phones don't). */
  supported: boolean;
  /** The person gave BandWith the access. */
  granted: boolean;
  /** The person turned BandWith's own rule off in the settings. */
  ruleOff: boolean;
  /** Do Not Disturb is on now, asked of the system. */
  active: boolean;
  /** Android 7 to 9: the one that is on is the person's own (a schedule, "for one hour"). Live leaves it as it is. */
  own?: boolean;
}

interface QuietLivePlugin {
  state(): Promise<NativeState>;
  start(opts: { when: string }): Promise<NativeState>;
  stop(): Promise<NativeState>;
  sound(opts: { on: boolean }): Promise<void>;
  openSettings(): Promise<void>;
  addListener(event: 'change', fn: (s: NativeState) => void): Promise<PluginListenerHandle>;
}

const BwQuietLive = registerPlugin<QuietLivePlugin>('BwQuietLive');

/** What can be done about calls on this device. */
export type QuietDevice =
  /** Android's app: BandWith does it, once allowed. */
  | 'android'
  | 'iphone'
  | 'ipad'
  | 'computer'
  /** A phone's or tablet's browser, or an Android without the access: by hand. */
  | 'device';

const isIpad = (): boolean =>
  typeof navigator !== 'undefined' && (/iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) > 1));

const hasPlugin = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('BwQuietLive');

/** Dev and e2e builds only (stripped from production): the device a page is drawn for (`__bwQuiet` on window). */
const devQuiet = (): { device?: QuietDevice; state?: NativeState } | null =>
  import.meta.env.DEV && typeof window !== 'undefined' ? ((window as unknown as { __bwQuiet?: { device?: QuietDevice; state?: NativeState } }).__bwQuiet ?? null) : null;

let native: NativeState | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const same = (a: NativeState | null, b: NativeState) =>
  !!a && a.supported === b.supported && a.granted === b.granted && a.ruleOff === b.ruleOff && a.active === b.active && !!a.own === !!b.own;
const take = (s: Partial<NativeState> | null | undefined) => {
  if (!s) return;
  const next: NativeState = { supported: s.supported === true, granted: s.granted === true, ruleOff: s.ruleOff === true, active: s.active === true, own: s.own === true };
  if (same(native, next)) return;
  native = next;
  tell();
};

export function quietDevice(): QuietDevice {
  const dev = devQuiet()?.device;
  if (dev) return dev;
  const platform = Capacitor.getPlatform();
  if (platform === 'ios') return isIpad() ? 'ipad' : 'iphone';
  if (platform === 'android') return hasPlugin() && native?.supported !== false ? 'android' : 'device';
  if (typeof navigator === 'undefined') return 'computer';
  return isIpad() || /iPhone|iPod|Android/.test(navigator.userAgent) ? 'device' : 'computer';
}

/** Whether this device goes quiet by itself in Live: known only on Android, never guessed. */
export type QuietKnown =
  /** Allowed: Do Not Disturb goes on with Live (and, while Live is open, the system says it is on). */
  | 'yes'
  /** Allowed, but BandWith's rule was turned off in the settings, or Live is open and the system says it is not on. */
  | 'off'
  /** Android 7 to 9: the person's own Do Not Disturb is on, and the calls it allows still ring. */
  | 'own'
  /** Android, not allowed yet. */
  | 'ask'
  /** Can't be known. */
  | 'unknown';

export function quietKnown(): QuietKnown {
  if (quietDevice() !== 'android') return 'unknown';
  const s = devQuiet()?.state ?? native;
  if (!s) return 'unknown';
  if (!s.granted) return 'ask';
  if (s.own) return 'own';
  if (s.ruleOff || (starting === 0 && onStageNow() && !liveRests() && !s.active)) return 'off';
  return 'yes';
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useQuietKnown = (): QuietKnown => useSyncExternalStore(subscribe, quietKnown, () => 'unknown');

/** Android: the page of the settings where the access is given (BandWith's own rule once it is). */
export async function openQuietSettings(): Promise<void> {
  // The system's settings are outside Live: locked, they wait for the unlock.
  if (lockGate(() => void openQuietSettings())) return;
  if (!hasPlugin()) return;
  try {
    await BwQuietLive.openSettings();
  } catch {
    /* a phone without that page */
  }
}

/** iPhone and iPad: its version, known once the app has asked. Until then the newest names. */
let ios = 27;
export const useAppleSystem = (): number => useSyncExternalStore(subscribe, () => ios, () => 27);

/** Live open, no touch, no other song and nothing playing for this long: nobody is on stage, and calls ring again. */
export const REST_MS = 3 * 3_600_000;

let onUsed = () => {};
/** The band starts, counts in, pauses or goes on (StageMode): the song may be the one already open, and nobody touched this phone. */
export const quietUsed = (): void => onUsed();

/** A start still on its way: not "off" yet. */
let starting = 0;
let wantQuiet = false;

async function live(on: boolean): Promise<void> {
  wantQuiet = on;
  if (!hasPlugin()) return;
  starting += 1;
  try {
    const s = on ? await BwQuietLive.start({ when: t('While you play') }) : await BwQuietLive.stop();
    // Closed (or opened) meanwhile: the later call has the last word.
    if (wantQuiet === on) take(s);
  } catch {
    /* the banner side still works; the row keeps asking */
  } finally {
    starting -= 1;
    tell();
  }
}

/**
 * Follows Live and sound for as long as the app runs (AuthenticatedApp): the device's Do Not Disturb on
 * Android, the audio preference on iPhone and iPad. A page that starts without Live first gives back what
 * an earlier one left on. A device left on Live for hours (REST_MS) is not kept quiet until its battery
 * is flat: the next touch or song brings the quiet back. Returns the way to end it, which gives everything back.
 */
export function startQuietLive(): () => void {
  let onStage = false;
  let sound = false;
  let audio = false;
  let open = onStageNow();
  let usedAt = performance.now();
  const used = () => {
    usedAt = performance.now();
    setLiveRests(false);
  };
  const cameBack = () => {
    if (document.visibilityState === 'visible') used();
  };
  const follow = () => {
    const s = soundNow();
    if (s || s !== sound || open !== onStageNow()) {
      open = onStageNow();
      used();
    }
    const now = open && !liveRests();
    if (now !== onStage) {
      onStage = now;
      void live(now);
    }
    if (s !== sound) {
      sound = s;
      if (hasPlugin()) void BwQuietLive.sound({ on: s }).catch(() => {});
    }
    if ((now || s) !== audio) {
      audio = now || s;
      void setQuietAudio(audio);
    }
  };
  if (!onStageNow()) void live(false);
  follow();
  const off = onQuietChange(follow);
  const offSong = onStageSong(used);
  onUsed = used;
  const TOUCHES = ['pointerdown', 'keydown', 'wheel'];
  TOUCHES.forEach((e) => document.addEventListener(e, used, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', cameBack);
  const look = setInterval(() => {
    if (!open || soundNow()) usedAt = performance.now();
    else if (performance.now() - usedAt >= REST_MS) setLiveRests(true);
  }, 60_000);
  let gone = false;
  void appleSystem().then((v) => {
    if (gone || v === null || v === ios) return;
    ios = v;
    tell();
  });
  const handles: PluginListenerHandle[] = [];
  const keep = (h: PluginListenerHandle) => (gone ? void h.remove() : void handles.push(h));
  if (hasPlugin()) {
    void BwQuietLive.addListener('change', (s) => {
      const before = native?.granted;
      take(s);
      // Allowed just now, from the row: quiet at once, not at the next Live.
      if (onStage && s.granted && !before) void live(true);
    }).then(keep).catch(() => {});
    void App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      void BwQuietLive.state()
        .then((s) => {
          const before = native?.granted;
          take(s);
          if (onStage && s.granted && !before) void live(true);
        })
        .catch(() => {});
    }).then(keep).catch(() => {});
  }
  return () => {
    gone = true;
    off();
    offSong();
    if (onUsed === used) onUsed = () => {};
    TOUCHES.forEach((e) => document.removeEventListener(e, used, { capture: true }));
    document.removeEventListener('visibilitychange', cameBack);
    clearInterval(look);
    setLiveRests(false);
    handles.splice(0).forEach((h) => void h.remove());
    if (onStage) void live(false);
    if (audio) void setQuietAudio(false);
  };
}

/* ── The step for the person: said once per device ── */

const ROW_KEY = 'bw:quiet-live:row';
type RowMemory = 'closed' | 'set';
const readRow = (): RowMemory | null => {
  try {
    const v = localStorage.getItem(ROW_KEY);
    return v === 'closed' || v === 'set' ? v : null;
  } catch {
    return null;
  }
};
/** For this Live only: the stage manager's row, and a storage that is full. */
let closedNow = false;
let startedNow = false;
onStageChange(() => {
  if (onStageNow()) return;
  closedNow = false;
  startedNow = false;
  tell();
});

/** X on the row. */
export function closeQuietRow(): void {
  closedNow = true;
  try {
    if (readRow() !== 'set') localStorage.setItem(ROW_KEY, 'closed');
  } catch {
    /* for this Live only */
  }
  tell();
}

/** iPhone and iPad: "Done, it's set". The person's word: the app can't see it. */
export function quietFocusSet(set: boolean): void {
  try {
    if (set) localStorage.setItem(ROW_KEY, 'set');
    else localStorage.removeItem(ROW_KEY);
  } catch {
    /* for this Live only */
  }
  closedNow = set;
  tell();
}
export const useQuietFocusSet = (): boolean => useSyncExternalStore(subscribe, () => readRow() === 'set', () => false);

/** A song has started: the row is gone for this Live, also between songs. */
export function quietRowStarted(): void {
  if (startedNow) return;
  startedNow = true;
  tell();
}

const MIXER: AudioOutput['kind'][] = ['usb', 'wired', 'hdmi'];
export const intoMixer = (o: AudioOutput | null | undefined): boolean => !!o && MIXER.includes(o.kind);

export type QuietRow = 'ask' | 'off' | 'own' | 'quiet' | null;

/**
 * The row in Live and in the stage manager's panel, or null.
 * `mixer`: this device is the stage manager's and plays into a mixer; the row closed for good comes back for it.
 */
export function quietRow({ mixer, started }: { mixer: boolean; started: boolean }): QuietRow {
  if (started || startedNow || closedNow || liveRests()) return null;
  const known = quietKnown();
  const memory = readRow();
  if (known === 'yes') return memory === 'closed' && !mixer ? null : 'quiet';
  if (memory === 'set' && known === 'unknown') return null;
  if (memory === 'closed' && !mixer) return null;
  if (quietDevice() === 'android' && known === 'unknown') return null; // not asked of the system yet
  return known === 'off' || known === 'own' ? known : 'ask';
}
export const useQuietRow = (o: { mixer: boolean; started: boolean }): QuietRow => useSyncExternalStore(subscribe, () => quietRow(o), () => null);

/* ── What arrived during Live: one quiet line after it ── */

let arrived = new Map<string, boolean>();
// What came for one person is never told to the next one on this device.
onDeviceAccountLeaves(() => void (arrived = new Map()));
/** A notification or a chat message came. Counted while Live is open, once however many ways it comes. */
export function noteArrived(data: Record<string, unknown> | null | undefined, id?: string): void {
  if (!onStageNow()) return;
  const key = data?.message_id ?? data?.messageId ?? data?.notification_id ?? id;
  arrived.set(key ? String(key) : `n${arrived.size}`, !!(data?.chat_id ?? data?.chatId));
}
/** How many, once: asked when Live closes. `chats`: they are all chat messages, which the inbox doesn't have. */
export function takeArrived(): { count: number; chats: boolean } {
  const all = [...arrived.values()];
  arrived = new Map();
  return { count: all.length, chats: all.length > 0 && all.every(Boolean) };
}

/** Test hook. */
export function __resetQuietLive(): void {
  native = null;
  ios = 27;
  setLiveRests(false);
  starting = 0;
  wantQuiet = false;
  closedNow = false;
  startedNow = false;
  arrived = new Map();
}
