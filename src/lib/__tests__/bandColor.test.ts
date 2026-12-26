import { describe, it, expect } from 'vitest';
import {
  BAND_COLORS,
  bandColorHex,
  chosenBandColor,
  defaultBandColor,
  resolveBandColors,
  withBandColor,
} from '../bandColor';

/**
 * Partner's request, 12-06: people who play in several bands need to tell
 * at a glance whose event is whose on the calendar. Each band gets a color
 * of its own (bands.settings.color, chosen by an admin, else automatic).
 */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
type V3 = [number, number, number];
const by = (m: V3[], v: V3) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V3;
/** How each kind of sight receives a color (Machado 2009, complete), in linear light. */
const SEES: Record<string, V3[]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'no red': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  'no green': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  'no blue': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
/** The color as it is perceived (OKLab, 0 to 100): equal distances look equally different. */
const seen = (hex: string, sight: string): V3 => {
  const linear = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as V3;
  const light = by(SEES[sight], linear).map((c) => Math.min(1, Math.max(0, c))) as V3;
  const cones = by([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], light).map(Math.cbrt) as V3;
  return by([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], cones).map((c) => c * 100) as V3;
};
const apart = (a: string, b: string, sight: string) => {
  const [p, q] = [seen(a, sight), seen(b, sight)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
// Vitest serves no CSS: the theme is read from disk (node hidden from the app's tsconfig).
const readTheme = async (): Promise<string> => {
  const FS = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return readFileSync(`${cwd}/src/styles/theme.css`, 'utf8');
};
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

describe('the band color palette', () => {
  it('is small, with unique keys and colors', () => {
    expect(BAND_COLORS.length).toBeGreaterThanOrEqual(6);
    expect(BAND_COLORS.length).toBeLessThanOrEqual(8);
    expect(new Set(BAND_COLORS.map((c) => c.key)).size).toBe(BAND_COLORS.length);
    expect(new Set(BAND_COLORS.map((c) => c.hex.toUpperCase())).size).toBe(BAND_COLORS.length);
  });

  // The dot is ringed with the text color of the surface it sits on, black or white (BandDot):
  // the ring is what makes it seen on every one, so a color may be light or dark, never both rings' twin.
  it.each(BAND_COLORS.map((c) => [c.key, c.hex] as const))('%s stands out from its ring, black or white', (_key, hex) => {
    expect(Math.max(contrast(hex, '#000000'), contrast(hex, '#FFFFFF'))).toBeGreaterThanOrEqual(4.5);
    expect(Math.min(contrast(hex, '#000000'), contrast(hex, '#FFFFFF'))).toBeGreaterThanOrEqual(1.5);
  });

  // Owner, Dec 25: calm, and no orange, amber or yellow. Who chose one of the other six still knows it: same hue.
  it.each(BAND_COLORS.map((c) => [c.key, c.hex] as const))('%s is calm, and still the color its admin chose', (key, hex) => {
    const [, x, y] = seen(hex, 'normal');
    const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    expect(Math.hypot(x, y)).toBeLessThan(18);
    expect(hue).toBeGreaterThan(110);
    const chosen: Partial<Record<string, number>> = { violet: 293, teal: 185, orchid: 323, cyan: 222, emerald: 151, moss: 132 };
    if (chosen[key]) expect(Math.abs(hue - chosen[key]!), `hue ${hue}`).toBeLessThan(15);
  });

  // The old set had pairs 2 apart for who doesn't tell red from green: two bands, one dot.
  it.each(Object.keys(SEES))('no two are alike, also with %s sight', (sight) => {
    for (const [i, a] of BAND_COLORS.entries())
      for (const b of BAND_COLORS.slice(0, i)) expect(apart(a.hex, b.hex, sight), `${a.key} and ${b.key}`).toBeGreaterThan(6.9);
  });

  // The calendar already speaks in colors: lime gig, blue rehearsal, slate
  // quote, pink personal, gray past. A band color must not pass for one.
  it('no band color is one of the event type colors', async () => {
    const themeCss = await readTheme();
    const kinds = [...themeCss.matchAll(/--accent-(?:gig|rehearsal|quote|personal|past):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]);
    expect(kinds.length).toBeGreaterThanOrEqual(5);
    for (const c of BAND_COLORS) for (const k of kinds) expect(apart(c.hex, k, 'normal'), `${c.key} vs ${k}`).toBeGreaterThan(11);
  });
});

describe('a band’s own choice (bands.settings.color)', () => {
  it('reads a palette key and nothing else', () => {
    expect(chosenBandColor({ color: 'teal' })).toBe('teal');
    expect(chosenBandColor({ color: '#ff0000' })).toBeNull();
    expect(chosenBandColor({ color: 42 })).toBeNull();
    expect(chosenBandColor(null)).toBeNull();
    expect(chosenBandColor('teal')).toBeNull();
  });

  it('is written next to the other settings, and removed for Automatic', () => {
    expect(withBandColor({ stage_units: 'imperial' }, 'violet')).toEqual({ stage_units: 'imperial', color: 'violet' });
    expect(withBandColor({ stage_units: 'imperial', color: 'violet' }, null)).toEqual({ stage_units: 'imperial' });
    expect(withBandColor(null, 'amber')).toEqual({ color: 'amber' });
  });
});

describe('the color of each of my bands', () => {
  it('a band with no choice always gets the same automatic color', () => {
    expect(defaultBandColor(A)).toBe(defaultBandColor(A));
    expect(BAND_COLORS.map((c) => c.key)).toContain(defaultBandColor(A));
  });

  it('the admin’s choice wins over the automatic color', () => {
    const colors = resolveBandColors([{ id: A, settings: { color: 'moss' } }]);
    expect(colors[A]).toEqual({ key: 'moss', hex: bandColorHex('moss') });
  });

  it('two bands with no choice never share a color', () => {
    // Every pair out of many ids: the automatic colors would collide often.
    const ids = Array.from({ length: 40 }, (_, i) => `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`);
    for (let i = 0; i < ids.length - 1; i++) {
      const colors = resolveBandColors([{ id: ids[i] }, { id: ids[i + 1] }, { id: A }]);
      expect(new Set(Object.values(colors).map((c) => c.key)).size).toBe(3);
    }
  });

  it('an automatic color steps aside for a color another band chose', () => {
    const taken = defaultBandColor(B);
    const colors = resolveBandColors([{ id: A, settings: { color: taken } }, { id: B }]);
    expect(colors[A].key).toBe(taken);
    expect(colors[B].key).not.toBe(taken);
  });

  it('does not depend on the order the bands come in', () => {
    const one = resolveBandColors([{ id: A }, { id: B }, { id: C, settings: { color: 'cyan' } }]);
    const two = resolveBandColors([{ id: C, settings: { color: 'cyan' } }, { id: B }, { id: A }]);
    expect(two).toEqual(one);
  });

  it('two bands that chose the same color both keep it (their admins decided)', () => {
    const colors = resolveBandColors([{ id: A, settings: { color: 'teal' } }, { id: B, settings: { color: 'teal' } }]);
    expect(colors[A].key).toBe('teal');
    expect(colors[B].key).toBe('teal');
  });

  it('more bands than colors: still a color each', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `${String(i).padStart(8, '0')}-aaaa-4000-8000-000000000000` }));
    const colors = resolveBandColors(many);
    expect(Object.keys(colors)).toHaveLength(12);
    expect(new Set(Object.values(colors).map((c) => c.key)).size).toBe(BAND_COLORS.length);
  });
});
