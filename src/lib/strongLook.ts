/**
 * The stronger look (2.0, asked by the owner on Dec 25): one large thing per
 * page, plain facts, the music drawn. Same pages, same functions. Band
 * flag `strong_look` (flags.ts, OFF by default; docs/flags.md). A test device
 * can force it with localStorage `bw-strong-look` = 'on' | 'off'.
 */
import { useMemo } from 'react';
import { useBandFlag } from '@/lib/flags';
import { useBand } from '@/lib/BandContext';
import { isRealBand } from '@/lib/bandFeatures';
import { bandMarks, type BandMark } from '@/lib/bandColor';

export const STRONG_LOOK_DEVICE_KEY = 'bw-strong-look';

const deviceChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(STRONG_LOOK_DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
};

export const strongLookOn = (bandFlag: boolean): boolean => deviceChoice() ?? bandFlag;

export function useStrongLook(bandId: string | null | undefined): boolean {
  return strongLookOn(useBandFlag(bandId, 'strong_look'));
}

/** My bands' marks, for where bands are mixed; none with one band, there is nothing to tell apart. */
export function useBandMarks(): Record<string, BandMark> {
  const { bands } = useBand();
  return useMemo(() => bandMarks((bands ?? []).filter(isRealBand)), [bands]);
}
