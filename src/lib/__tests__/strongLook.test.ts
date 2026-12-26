import { afterEach, describe, expect, it } from 'vitest';
import { FLAG_DEFAULTS } from '../flags';
import { BAND_COLORS } from '../bandColor';
import { BAND_INKS, contrast, STRONG_LOOK_DEVICE_KEY, strongLookOn } from '../strongLook';

afterEach(() => localStorage.clear());

describe('strong_look', () => {
  it('is off until somebody turns it on', () => {
    expect(FLAG_DEFAULTS.strong_look).toBe(false);
    expect(strongLookOn(false)).toBe(false);
    localStorage.setItem(STRONG_LOOK_DEVICE_KEY, 'on');
    expect(strongLookOn(false)).toBe(true);
    localStorage.setItem(STRONG_LOOK_DEVICE_KEY, 'off');
    expect(strongLookOn(true)).toBe(false);
  });
  it.each(BAND_COLORS.map((c) => c.key))('%s reads as text and as a drawing, light and dark', (key) => {
    const ink = BAND_INKS[key];
    expect(contrast(ink.fill, ink.onFill)).toBeGreaterThanOrEqual(4.5);
    // The black display, the dark cards and page; the light card and page.
    for (const bg of ['#1C1C1C', '#3B3B3B']) expect(contrast(ink.onDark, bg)).toBeGreaterThanOrEqual(3);
    for (const bg of ['#F2F0ED', '#E4E2DE']) expect(contrast(ink.onLight, bg)).toBeGreaterThanOrEqual(3);
  });
});
