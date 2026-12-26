import { afterEach, describe, expect, it } from 'vitest';
import { FLAG_DEFAULTS } from '../flags';
import { BAND_COLORS } from '../bandColor';
import { CALM_COLORS, calmMarks, STRONG_LOOK_DEVICE_KEY, strongLookOn } from '../strongLook';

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
  it.each(BAND_COLORS.map((c) => c.key))("%s is drawn from the calm set: no orange, amber, red or lime", (key) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(CALM_COLORS[key].slice(i, i + 2), 16));
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    const h = ((max === r ? (g - b) / (max - min) : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4) * 60 + 360) % 360;
    expect(h).toBeGreaterThan(150);
    expect(h).toBeLessThan(300);
  });
  it('changes only what is drawn: the band keeps its saved color', () => {
    expect(new Set(Object.values(CALM_COLORS)).size).toBe(BAND_COLORS.length);
    const saved = { a: { name: 'A', color: { key: 'tangerine' as const, hex: '#E8590C' } } };
    expect(calmMarks(saved).a.color).toEqual({ key: 'tangerine', hex: CALM_COLORS.tangerine });
    expect(saved.a.color.hex).toBe('#E8590C');
  });
});
