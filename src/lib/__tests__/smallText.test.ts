/** The app's small text can be read: its sizes, in order, and its gray on every surface, light and dark. */
import { describe, expect, it } from 'vitest';

const FS = 'node:fs';
const css = async (name: string): Promise<string> => {
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  return readFileSync(`src/styles/${name}.css`, 'utf8');
};
const ORDER = ['bw-label-xs', 'bw-label-sm', 'bw-label-md', 'bw-body-sm'];
const sizes = (text: string, before: string) =>
  ORDER.map((c) => Number(text.split('\n').find((l) => l.trim().startsWith(`${before}.${c} { font-size:`))?.match(/font-size: ([\d.]+)px/)?.[1]));
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('small text', () => {
  it('nothing of the type scale is under 12 px, each step above the one before', async () => {
    const phone = sizes(await css('fonts'), '');
    expect(phone).toEqual([12, 12.5, 13, 15]);
    // The Duo's are one step larger, never smaller than the phone's.
    const index = await css('index');
    for (const at of ['.bw-fold-display ', ':root[data-bw-rail-host] ', ':root[data-bw-rail-host] .bw-fold-display ']) {
      sizes(index, at).forEach((size, i) => {
        expect(size, `${at}${ORDER[i]}`).toBeGreaterThan(phone[i]);
        if (i) expect(size, `${at}${ORDER[i]}`).toBeGreaterThan(sizes(index, at)[i - 1]);
      });
    }
  });

  it('an explanation: 7:1 on the page and its cards, 4.5:1 on the grayest surface', async () => {
    const theme = await css('theme');
    const all = (name: string) => [...theme.matchAll(new RegExp(`^\\s+--${name}: (#[0-9A-Fa-f]{6});`, 'gm'))].map((m) => m[1]);
    [0, 1].forEach((i) => {
      const gray = all('explain-fg')[i];
      for (const at of ['bg', 'card']) expect(contrast(gray, all(at)[i]), `${at} ${i ? 'dark' : 'light'}`).toBeGreaterThanOrEqual(7);
      expect(contrast(gray, all('muted')[i]), i ? 'dark' : 'light').toBeGreaterThanOrEqual(4.5);
    });
  });
});
