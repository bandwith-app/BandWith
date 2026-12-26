/**
 * The text on the clipboard, read only when the person taps Paste (never by
 * itself: iPhone and Android show their own notice when an app reads it).
 *
 * On Android the page can't read it (the WebView says no), so the app's own
 * plugin does (ClipboardTextPlugin.java); an older install without it, or a
 * browser that refuses, throws and the caller offers a box to paste into.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

const native = registerPlugin<{ read: () => Promise<{ text: string }> }>('BwClipboard');
const viaPlugin = () => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('BwClipboard');

/** Whether a Paste button can work here at all: without it, none is shown. */
export function canReadClipboard(): boolean {
  if (viaPlugin()) return true;
  // An Android install without the plugin: the function is there, and always refuses.
  if (Capacitor.getPlatform() === 'android') return false;
  return typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';
}

/** The browser was told never to let this site read it: every tap would do nothing. (Safari has no such answer.) */
export async function clipboardBlocked(): Promise<boolean> {
  if (viaPlugin()) return false;
  try {
    return (await navigator.permissions.query({ name: 'clipboard-read' as PermissionName })).state === 'denied';
  } catch {
    return false;
  }
}

export async function readClipboardText(): Promise<string> {
  if (viaPlugin()) return (await native.read()).text;
  if (!navigator.clipboard?.readText) throw new Error('no clipboard');
  return navigator.clipboard.readText();
}
