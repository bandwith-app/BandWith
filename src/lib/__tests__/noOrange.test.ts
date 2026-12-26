import { beforeAll, describe, expect, it } from 'vitest';

/**
 * No orange, amber or yellow among the app's elements (owner, 12-25). What waits or needs a look is
 * said in words, in the ink, with an icon or an empty ring; red is for what is wrong or late, lime for
 * the action and what is live now.
 */
const code = import.meta.glob('/src/**/*.{ts,tsx,css}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const src = Object.entries(code)
  .map(([path, text]) => ({ path: path.slice(1), text }))
  .filter(({ path }) => !/__tests__|\/locales\/|src\/test\//.test(path));
let theme = '';
beforeAll(async () => {
  // vitest hands out empty stylesheets: read from the disk.
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  for (const file of src) if (file.path.endsWith('.css')) file.text = readFileSync(`${root}/${file.path}`, 'utf8');
  theme = src.find(({ path }) => path === 'src/styles/theme.css')!.text;
});

/** A color somebody chose or that names a person or a company, always beside its name: not the app's own. */
const NOT_THE_APPS: Record<string, string> = {
  'src/app/components/quotes/BrandColorPicker.tsx': 'the color of the band’s own quotes',
  'src/app/components/icons/brand-icons.tsx': 'Google’s logo',
  'src/lib/songPage/paperMarks.tsx': 'the highlighter on a chart',
};

/** The yellow of a highlighter a musician picks for their own words (the pencil): ink, never an element. */
const HIGHLIGHTER = /--marker-y: #[0-9A-F]{6};/g;

const hue = (r: number, g: number, b: number) => {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const d = max - min;
  const l = (max + min) / 2;
  if (!d) return { h: 0, s: 0, l };
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)), l };
};
const isOrange = (r: number, g: number, b: number) => {
  const { h, s, l } = hue(r, g, b);
  return h >= 14 && h <= 55 && s > 0.35 && l > 0.12 && l < 0.92;
};
const orangesIn = (css: string): string[] => [
  // '#742' in a comment is an issue, not a color.
  ...[...css.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, ' ').matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})(?:[0-9a-f]{2})?\b/gi)]
    .filter(([, h]) => {
      const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
      return isOrange(parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16));
    })
    .map(([m]) => m),
  ...[...css.matchAll(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/g)].filter(([, r, g, b]) => isOrange(+r, +g, +b)).map(([m]) => m),
];

describe('no orange among the elements', () => {
  it('the check itself sees an orange, and not the red, the lime or the warm grays', () => {
    expect(orangesIn('a{color:#FFB020} b{color:rgba(161, 92, 0, .5)}')).toHaveLength(2);
    expect(orangesIn('a{color:#C41414} b{color:#D5FB46} c{color:#858E9A} /* #760 */')).toEqual([]);
  });

  it('reads the whole app, its styles too', () => {
    expect(src.length).toBeGreaterThan(500);
    expect(theme).toContain('--warning:');
  });

  it('no Tailwind amber, orange or yellow', () => {
    const found = src.flatMap(({ path, text }) => [...text.matchAll(/\b[a-z]+-(amber|orange|yellow)-\d{2,3}\b/g)].map((m) => `${path}: ${m[0]}`));
    expect(found).toEqual([]);
  });

  it('no orange written as a number', () => {
    const found = src.filter(({ path }) => !NOT_THE_APPS[path]).flatMap(({ path, text }) => orangesIn(text.replace(HIGHLIGHTER, '')).map((c) => `${path}: ${c}`));
    expect(found).toEqual([]);
  });

  // The brown behind quotes and gigs not confirmed passed the test above, and the owner saw it as orange.
  it('a quote and a gig not confirmed yet: a cool gray, its words at 4.5:1', () => {
    const token = (name: string) => new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`).exec(theme)![1];
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [r, g, b] = rgb(token('accent-quote'));
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThanOrEqual(g);
    const lum = (hex: string) => rgb(hex).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    expect((lum(token('accent-quote')) + 0.05) / (lum(token('accent-quote-fg')) + 0.05)).toBeGreaterThanOrEqual(4.5);
    // Lighter than a gig that is past or called off: never the same gray.
    expect((lum(token('accent-quote')) + 0.05) / (lum(token('accent-past')) + 0.05)).toBeGreaterThanOrEqual(1.8);
    for (const { path, text } of src) expect(text, path).not.toMatch(/bg-accent-quote text-white/);
  });

  it('nothing tells itself apart by the warning color: it is the ink', () => {
    const found = src
      .flatMap(({ path, text }) => [...text.matchAll(/\b(bg|text|border|ring|fill|stroke)-warning\b|var\(--(warning|amber)\)/g)].map((m) => `${path}: ${m[0]}`))
      .filter((f) => !f.startsWith('src/styles/theme.css'));
    expect(found).toEqual([]);
  });

  it.each([['light', ':root'], ['dark', '.dark']])('the ink reads at 7:1 or more on every ground (%s)', (_name, selector) => {
    const blocks = theme.split('\n}').filter((b) => b.includes(`${selector} {`) && b.includes('--warning:'));
    expect(blocks).toHaveLength(1);
    const token = (name: string) => new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`).exec(blocks[0])![1];
    const lum = (hex: string) =>
      [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    expect(token('warning')).toBe(token('fg'));
    for (const ground of ['bg', 'card', 'muted']) expect(ratio(token('warning'), token(ground)), ground).toBeGreaterThanOrEqual(7);
    expect(ratio(token('warning'), token('warning-fg'))).toBeGreaterThanOrEqual(7);
  });
});
