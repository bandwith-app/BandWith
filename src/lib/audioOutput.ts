/**
 * Where the device's audio comes out (stage manager mode, the Regia):
 * ios/App/App/AudioOutputPlugin.swift and the Android twin. Most tablets
 * and phones have no headphone jack any more, so the Regia reaches the
 * mixer through USB-C; if the cable comes out, the sound moves to the
 * built-in speaker. The Regia's bar shows the output (and warns) so that is
 * seen at once. In a browser the output can't be read: null.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type AudioOutputKind = 'usb' | 'wired' | 'hdmi' | 'airplay' | 'bluetooth' | 'speaker' | 'other';

export interface AudioOutput {
  kind: AudioOutputKind;
  /** The device's own name for it ("USB-C to 3.5mm adapter", "Scarlett 2i2"). */
  name: string;
}

interface AudioOutputPlugin {
  current(): Promise<AudioOutput>;
  setPlayback(opts: { on: boolean }): Promise<AudioOutput>;
  setQuiet(opts: { on: boolean }): Promise<void>;
  system(): Promise<{ major: number }>;
  addListener(event: 'change', fn: (o: AudioOutput) => void): Promise<PluginListenerHandle>;
  addListener(event: 'interruption', fn: (e: AudioInterruption) => void): Promise<PluginListenerHandle>;
}

/** iPhone and iPad: a call or another app took the sound, or gave it back (the session is active again by then). */
export interface AudioInterruption {
  state: 'began' | 'ended';
  /** iOS says that playing again is expected (a refused call), not a sound the person moved to. */
  resume: boolean;
}

const BwAudioOutput = registerPlugin<AudioOutputPlugin>('BwAudioOutput');

const KINDS: AudioOutputKind[] = ['usb', 'wired', 'hdmi', 'airplay', 'bluetooth', 'speaker', 'other'];
const clean = (o: unknown): AudioOutput | null => {
  const p = (o ?? {}) as Record<string, unknown>;
  const kind = KINDS.includes(p.kind as AudioOutputKind) ? (p.kind as AudioOutputKind) : 'other';
  return { kind, name: typeof p.name === 'string' ? p.name.slice(0, 80) : '' };
};

/** True when the native shell has the plugin (older app builds don't). */
const native = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BwAudioOutput');

/**
 * Dev and e2e builds only (stripped from production): the output the native
 * plugin would report, so the speaker warning can be laid out and tested in
 * a browser (release gate 12-03: the warning took the Duo closed's setlist).
 */
const devOutput = (): AudioOutput | null => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const o = (window as unknown as { __bwAudioOutput?: unknown }).__bwAudioOutput;
  return o ? clean(o) : null;
};

/** iPhone and iPad: the system's version (15 to 27), or null. The page alone can’t know it: on iPad it says it is a Mac. */
export async function appleSystem(): Promise<number | null> {
  if (Capacitor.getPlatform() !== 'ios' || !native()) return null;
  try {
    const { major } = await BwAudioOutput.system();
    return Number.isFinite(major) ? major : null;
  } catch {
    return null; // an app without it
  }
}

export async function currentAudioOutput(): Promise<AudioOutput | null> {
  const dev = devOutput();
  if (dev) return dev;
  if (!native()) return null;
  try {
    return clean(await BwAudioOutput.current());
  } catch {
    return null;
  }
}

/** Follows output changes (a cable plugged in or pulled out). Returns the unsubscribe. */
export function onAudioOutputChange(fn: (o: AudioOutput) => void): () => void {
  if (!native()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let gone = false;
  void BwAudioOutput.addListener('change', (o) => {
    const c = clean(o);
    if (c) fn(c);
  }).then((h) => {
    if (gone) void h.remove();
    else handle = h;
  });
  return () => {
    gone = true;
    void handle?.remove();
  };
}

/** iOS: the "playback" audio session while the Regia is on (silent switch, screen lock). */
export async function setPlaybackSession(on: boolean): Promise<void> {
  if (!native()) return;
  try {
    await BwAudioOutput.setPlayback({ on });
  } catch {
    /* the <audio> element still plays as media */
  }
}

/**
 * iPhone and iPad: ask the system not to take the sound for ringtones and alerts while Live is open or
 * something plays (a preference: with incoming calls set to Full Screen, iOS doesn't follow it, and an
 * answered call always takes the sound). Older builds and Android: nothing to do.
 */
export async function setQuietAudio(on: boolean): Promise<void> {
  if (!native() || Capacitor.getPlatform() !== 'ios') return;
  try {
    await BwAudioOutput.setQuiet({ on });
  } catch {
    /* a build from before it */
  }
}

/** iPhone and iPad: the sound was taken or came back. Nothing is started here: only what is still playing by the band's clock may go on. */
export function onAudioInterruption(fn: (e: AudioInterruption) => void): () => void {
  if (!native() || Capacitor.getPlatform() !== 'ios') return () => {};
  let handle: PluginListenerHandle | null = null;
  let gone = false;
  void BwAudioOutput.addListener('interruption', (e) => fn({ state: e?.state === 'ended' ? 'ended' : 'began', resume: e?.resume === true })).then((h) => {
    if (gone) void h.remove();
    else handle = h;
  });
  return () => {
    gone = true;
    void handle?.remove();
  };
}

/** The output can't be trusted for a gig: the built-in speaker, or Bluetooth (late, can drop out). */
export const outputWarning = (o: AudioOutput | null): 'speaker' | 'bluetooth' | null =>
  o?.kind === 'speaker' ? 'speaker' : o?.kind === 'bluetooth' || o?.kind === 'airplay' ? 'bluetooth' : null;
