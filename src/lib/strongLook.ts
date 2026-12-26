/**
 * The stronger look (2.0, asked by the owner on Dec 25): one large thing per
 * page, the band's color, the music drawn. Same pages, same functions. Band
 * flag `strong_look` (flags.ts, OFF by default; docs/flags.md). A test device
 * can force it with localStorage `bw-strong-look` = 'on' | 'off'.
 */
import { useMemo } from 'react';
import { useBandFlag } from '@/lib/flags';
import { useBand } from '@/lib/BandContext';
import { isRealBand } from '@/lib/bandFeatures';
import { BAND_COLORS, bandMarks, chosenBandColor, bandColorHex, type BandColor, type BandColorKey } from '@/lib/bandColor';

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

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const luminance = (hex: string): number => {
  const [r, g, b] = [0, 1, 2].map((i) => {
    const c = channel(hex, i) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** A lighter tone of the same color, for the black display and the dark theme. */
const lighter = (hex: string, by: number): string =>
  `#${[0, 1, 2].map((i) => Math.round(channel(hex, i) + (255 - channel(hex, i)) * by).toString(16).padStart(2, '0')).join('')}`;
/** A darker one, for a drawing on the light theme's page and cards (3:1 or more). */
const darker = (hex: string, by: number): string => `#${[0, 1, 2].map((i) => Math.round(channel(hex, i) * (1 - by)).toString(16).padStart(2, '0')).join('')}`;
/** Only as dark as it takes: an orange stays orange, away from the red of errors. */
const onPage = (hex: string): string => {
  for (let by = 0; by < 0.5; by += 0.02) if (contrast(darker(hex, by), '#E4E2DE') >= 3.1) return darker(hex, by);
  return darker(hex, 0.5);
};

export interface BandInk {
  /** The band's color as a surface (its name on it). */
  fill: string;
  /** Text on `fill`: black or white, whichever reads better (4.5:1 or more for all eight). */
  onFill: string;
  /** The color drawn on the black display and on the dark theme's cards. */
  onDark: string;
  /** The color drawn on the light theme's page and cards. */
  onLight: string;
}

export const bandInk = (key: BandColorKey): BandInk => {
  const hex = bandColorHex(key);
  return { fill: hex, onFill: contrast(hex, '#000000') >= contrast(hex, '#FFFFFF') ? '#000000' : '#FFFFFF', onDark: lighter(hex, 0.28), onLight: onPage(hex) };
};
export const BAND_INKS = Object.fromEntries(BAND_COLORS.map((c) => [c.key, bandInk(c.key)])) as Record<BandColorKey, BandInk>;

export interface BandLook {
  name: string;
  /** Null: one band and no color chosen. There is nothing to tell apart, so the music is black or white. */
  ink: BandInk | null;
  color: BandColor | null;
  /** More than one band: the name is said next to its color. */
  many: boolean;
}

/** The look of each of my bands: the same color as its dot in Calendar and Home (lib/bandColor). */
export function useBandLook(): (bandId: string | null | undefined) => BandLook {
  const { bands } = useBand();
  return useMemo(() => {
    const real = (bands ?? []).filter(isRealBand);
    const marks = bandMarks(real);
    return (bandId) => {
      const band = real.find((b) => b.id === bandId);
      const mark = bandId ? marks[bandId] : undefined;
      const chosen = mark ? null : chosenBandColor((band as { settings?: unknown } | undefined)?.settings);
      const color = mark?.color ?? (chosen ? { key: chosen, hex: bandColorHex(chosen) } : null);
      return { name: band?.name ?? '', color, ink: color ? BAND_INKS[color.key] : null, many: !!mark };
    };
  }, [bands]);
}
