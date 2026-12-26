import { beforeAll, describe, expect, it } from 'vitest';

/** Singers 4 and 7 (a slate and an olive) took the place of an orange and a gold: read well, and never mistaken for another singer. */
let css = '';
beforeAll(async () => {
  // vitest hands out empty stylesheets: read from the disk.
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  css = readFileSync(`${root}/src/styles/singers.css`, 'utf8');
});

type V = [number, number, number];
const linear = (hex: string): V => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as V;
const contrast = (a: string, b: string) => {
  const [x, y] = [a, b].map((c) => linear(c)).map(([r, g, bl]) => 0.2126 * r + 0.7152 * g + 0.0722 * bl);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** As seen by everyone, and without red (protan) or green (deutan): Machado et al. 2009. */
const EYES: V[][] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
];
const oklab = ([r, g, b]: V): V => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (a: string, b: string) =>
  Math.min(
    ...EYES.map((eye) => {
      const seen = [a, b].map((c) => oklab(eye.map((row) => Math.min(1, Math.max(0, row.reduce((n, k, i) => n + k * linear(c)[i], 0)))) as V));
      return 100 * Math.hypot(...seen[0].map((x, i) => x - seen[1][i]));
    }),
  );
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  return (max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4) * 60;
};

describe.each([
  ['light', 0, ['#E5E3E0', '#F2F0ED']],
  ['dark', 1, ['#313131', '#3B3B3B', '#1C1C1C', '#000000']],
] as const)('the singers’ colors, %s', (_name, block, pages) => {
  const color = (n: number) => [...css.matchAll(new RegExp(`--singer-${n}: (#[0-9a-f]{6})`, 'g'))][block][1];

  it.each([4, 7])('singer %i: no orange or yellow, reads at 4.5:1, apart from every other singer', (n) => {
    expect(hue(color(n))).toBeGreaterThan(58);
    for (const page of pages) expect(contrast(color(n), page), page).toBeGreaterThanOrEqual(4.5);
    for (const other of [1, 2, 3, 4, 5, 6, 7, 8].filter((x) => x !== n)) expect(apart(color(n), color(other)), `${other}`).toBeGreaterThan(6.5);
  });
});
