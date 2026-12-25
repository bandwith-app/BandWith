/**
 * What this device is connected with, read in this one place. The apps say it themselves
 * (ConnectionPlugin.swift and its Android twin): an iPhone's web view doesn't, and neither web view
 * says a personal hotspot is mobile data. In a browser it is what the browser says, often nothing
 * ('unknown').
 * What downloads by itself takes 'unknown' for Wi-Fi; a big download asked for by hand asks first.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type Connection = 'wifi' | 'cellular' | 'unknown';

interface ConnectionPlugin {
  /** `metered`: the system says this costs data (mobile data, a hotspot, a Wi-Fi marked as metered). */
  current(): Promise<{ type?: string; metered?: boolean }>;
  addListener(event: 'change', fn: (s: { type?: string; metered?: boolean }) => void): Promise<PluginListenerHandle>;
}

/** 'asking': no answer from the app yet. 'none': no connection, as between Wi-Fi and mobile data. */
type Told = Connection | 'none' | 'asking';
let told: Told = 'asking';
/** null: not looked for yet. false: a browser, or an app from before it. */
let bridge: boolean | null = null;
const listeners = new Set<() => void>();

const tell = (s: { type?: string; metered?: boolean } | null | undefined) => {
  const before = told;
  if (s?.type === 'none') told = 'none';
  else if (s?.type === 'cellular' || s?.metered === true) told = 'cellular';
  else told = s?.type === 'wifi' ? 'wifi' : 'unknown';
  if (told !== before) for (const fn of [...listeners]) fn();
};

/** The app's own reading, started at the first question and followed from then on. */
const native = (): boolean => {
  if (bridge !== null) return bridge;
  bridge = Capacitor.isNativePlatform() && !!Capacitor.isPluginAvailable?.('BwConnection');
  if (!bridge) return false;
  const plugin = registerPlugin<ConnectionPlugin>('BwConnection');
  void plugin.addListener('change', tell).catch(() => undefined);
  // A change that came meanwhile is newer than this answer.
  void plugin.current().then((s) => told === 'asking' && tell(s), () => told === 'asking' && tell(null));
  return true;
};

type NetInfo = EventTarget & { type?: string };
const info = (): NetInfo | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as { connection?: NetInfo }).connection);

export const connectionNow = (): Connection => {
  if (native()) return told === 'none' || told === 'asking' ? 'unknown' : told;
  const type = info()?.type;
  if (type === 'cellular') return 'cellular';
  return type === 'wifi' || type === 'ethernet' ? 'wifi' : 'unknown';
};

/** This device can say what it is connected with. */
export const canTellWifi = (): boolean => native() || !!info()?.type;

/**
 * What downloads by itself with "Wi-Fi only" on waits now: mobile data, or the app has not said yet,
 * or nothing at all (the moment between Wi-Fi and mobile data). Where nobody can tell it goes on.
 */
export const notOnWifi = (): boolean => (native() && (told === 'none' || told === 'asking')) || connectionNow() === 'cellular';

/** From mobile data to Wi-Fi, or back. */
export const onConnectionChange = (fn: () => void): (() => void) => {
  if (native()) {
    const own = () => fn();
    listeners.add(own);
    return () => void listeners.delete(own);
  }
  const c = info();
  c?.addEventListener?.('change', fn);
  return () => c?.removeEventListener?.('change', fn);
};
