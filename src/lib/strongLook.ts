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
import { bandMarks, type BandColorKey, type BandMark } from '@/lib/bandColor';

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

/**
 * Where bands are mixed, each has a small mark beside its name, from a calm
 * set that sits with lime, black and stone: no orange, amber, red or green
 * near the lime. One for each color a band can have (lib/bandColor): what is
 * saved stays as it is, only the drawing changes.
 */
export const CALM_COLORS: Record<BandColorKey, string> = {
  violet: '#6F5FD6',
  tangerine: '#A9C4DC',
  teal: '#1F8A86',
  orchid: '#A77BC9',
  amber: '#5D6B80',
  cyan: '#3E93BD',
  emerald: '#2F6F5E',
  moss: '#C9BFE8',
};
export const calmMarks = (marks: Record<string, BandMark>): Record<string, BandMark> =>
  Object.fromEntries(Object.entries(marks).map(([id, m]) => [id, { ...m, color: { ...m.color, hex: CALM_COLORS[m.color.key] } }]));

/** My bands' marks, calm; none with one band, there is nothing to tell apart. */
export function useCalmMarks(): Record<string, BandMark> {
  const { bands } = useBand();
  return useMemo(() => calmMarks(bandMarks((bands ?? []).filter(isRealBand))), [bands]);
}
