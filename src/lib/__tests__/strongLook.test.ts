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
    // Its name's chip on the lime of a gig.
    expect(contrast(ink.fill, '#D5FB46')).toBeGreaterThanOrEqual(2.5);
  });
  it.each(BAND_COLORS.map((c) => c.key))('%s is far from the lime of actions and the red of errors', (key) => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const hue = (hex: string) => {
      const [r, g, b] = rgb(hex);
      const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
      const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
      return (h * 60 + 360) % 360;
    };
    const apart = (a: string, b: string) => Math.min(Math.abs(hue(a) - hue(b)), 360 - Math.abs(hue(a) - hue(b)));
    const ink = BAND_INKS[key];
    for (const c of [ink.fill, ink.onLight, ink.onDark]) {
      expect(apart(c, '#C41414')).toBeGreaterThanOrEqual(15);
      // Moss is a green too: what keeps it apart is how much darker it is.
      if (apart(c, '#D5FB46') < 30) expect(contrast(c, '#D5FB46')).toBeGreaterThanOrEqual(1.9);
    }
  });
});
