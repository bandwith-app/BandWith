import { Capacitor } from '@capacitor/core';

/** A phone, a tablet or a browser that can hand a text to another app (WhatsApp, Messages). */
export const canShareText = (): boolean =>
  Capacitor.isNativePlatform() || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

/** The device's share sheet with a text; where there is none, copied. 'closed': the sheet went away with nothing sent. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'closed' | 'failed'> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text });
      return 'shared';
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, text });
      return 'shared';
    }
  } catch {
    return 'closed';
  }
  return copyText(text);
}

/** Straight from the tap: a copy after an await is refused on iOS. */
export async function copyText(text: string): Promise<'copied' | 'failed'> {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
