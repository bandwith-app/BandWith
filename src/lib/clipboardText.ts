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

export async function readClipboardText(): Promise<string> {
  if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('BwClipboard')) return (await native.read()).text;
  if (!navigator.clipboard?.readText) throw new Error('no clipboard');
  return navigator.clipboard.readText();
}
