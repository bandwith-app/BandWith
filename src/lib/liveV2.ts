/**
 * Live mode v2 (plan docs/plans/live-v2-and-feedback.md, part L) is behind
 * the band flag `live_v2` (flags.ts, ON by default since 2.0; docs/flags.md). A test
 * device can force it with localStorage `bw-live-v2` = 'on' | 'off'
 * (emulator gate, two-phone checks), whatever the band says.
 */
import { useBandFlag } from '@/lib/flags';

export const LIVE_V2_DEVICE_KEY = 'bw-live-v2';

const deviceChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(LIVE_V2_DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
};

/** The device's forced choice if any, else the band's flag. */
export const liveV2On = (bandFlag: boolean): boolean => deviceChoice() ?? bandFlag;

/** Live v2 for this band on this device. */
export function useLiveV2(bandId: string | null | undefined): boolean {
  return liveV2On(useBandFlag(bandId, 'live_v2'));
}
