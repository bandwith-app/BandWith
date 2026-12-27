/**
 * "This device is full": why something meant to stay here didn't. A download that doesn't land says it in the
 * system's own words and language, or not at all, so the phone is asked how much room it has (ConnectionPlugin,
 * `room`); a browser says it when it refuses to write.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

let fullAt = 0;
export const noteDeviceFull = (): void => void (fullAt = Date.now());
/** Something didn't fit since then. */
export const deviceFullSince = (at: number): boolean => fullAt > 0 && fullAt >= at;

let made = 0;
/** Something kept here went: what found no room may find it now. */
export const noteRoomMade = (): void => void made++;
/** Another number than before: room was made since. */
export const roomsMade = (): number => made;

export const isNoRoom = (e: unknown): boolean => (e as { name?: unknown } | null)?.name === 'QuotaExceededError';

/** Under this a phone is full, whatever it was asked to keep. */
const FULL_BYTES = 10 * 1024 * 1024;
let plugin: { room(): Promise<{ bytes?: number }> } | null = null;

/** Something of this size (0: not known) didn't stay on the phone: for lack of room? */
export async function noteIfNoRoom(size: number): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform() || Capacitor.isPluginAvailable?.('BwConnection') === false) return;
    const { bytes } = await (plugin ??= registerPlugin<NonNullable<typeof plugin>>('BwConnection')).room();
    if (typeof bytes === 'number' && bytes < Math.max(size * 1.1, FULL_BYTES)) noteDeviceFull();
  } catch {
    /* it doesn't say */
  }
}
