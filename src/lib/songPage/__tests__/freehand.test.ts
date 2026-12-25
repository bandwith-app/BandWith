import { describe, expect, it } from 'vitest';
import { farFrom, heldBy, keep, laid, spotFrom, spotIn } from '../freehand';

const room = (left: number, top: number, width: number, height = 20) => ({ left, top, width, height });
// two lines of words
const page = (k = 1, dy = 0) => [room(0, dy, 40 * k, 20 * k), room(50 * k, dy, 60 * k, 20 * k), room(120 * k, dy, 30 * k, 20 * k), room(0, dy + 30 * k, 50 * k, 20 * k), room(60 * k, dy + 30 * k, 50 * k, 20 * k)];
const close = (a: number[][], b: number[][]) => a.forEach((p, i) => { expect(Math.abs(p[0] - b[i][0])).toBeLessThan(0.6); expect(Math.abs(p[1] - b[i][1])).toBeLessThan(0.6); });

describe('a line drawn over words', () => {
  const wave: [number, number][] = [[52, 22], [70, 27], [90, 20], [110, 27], [140, 22]];
  it('is held by the first and last word it passes', () => { expect(heldBy(wave, page())).toEqual([1, 2]); expect(heldBy([[20, 10], [30, 45]], page())).toEqual([0, 3]); });
  it('in the margin, by the nearest', () => expect(heldBy([[300, 5], [310, 12]], page())).toEqual([2, 2]));
  it('a quick finger does not skip what lies between', () => expect(heldBy([[0, 10], [150, 10]], page())).toEqual([0, 2]));
  it('comes back where it was', () => { const p = page(), d = keep(wave, p[1], p[2]); close(laid(d, p[1], p[2]), wave); });
  it('goes with its words, and grows with the text', () => { const p = page(), d = keep(wave, p[1], p[2]), q = page(1.5, 100); close(laid(d, q[1], q[2]), wave.map(([x, y]) => [x * 1.5, 100 + y * 1.5])); });
  it('keeps its shape when a word goes to the next line', () => { const p = page(), d = keep(wave, p[1], p[2]), l = laid(d, room(200, 0, 60), room(0, 30, 30)); close(l, wave.map(([x, y]) => [x + 150, y])); });
  it('is met on the line, not in the room around it', () => { const l: [number, number][] = [[0, 0], [100, 0], [100, 100]]; expect(farFrom(l, 50, 3)).toBe(3); expect(farFrom(l, 30, 70)).toBeGreaterThan(60); });
});

describe('words in an empty spot', () => {
  const r = { left: 40, top: 100, width: 80, height: 20 };
  it('come back where they were put', () => { for (const bar of [false, true]) { const [x, y] = spotIn(spotFrom([130, 85], r, bar), r, bar); expect(Math.abs(x - 130) + Math.abs(y - 85)).toBeLessThan(1); } });
  it('grow with a word, and keep their part of a bar', () => { expect(spotIn('2,1', { ...r, height: 40 }, false)).toEqual([120, 140]); expect(spotIn('0.5,1', { ...r, width: 200 }, true)).toEqual([140, 120]); });
});
