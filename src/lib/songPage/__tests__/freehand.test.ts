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
  // Three staves of 40, 70 apart, in a bar that starts 20 over the first; then a fourth put over one of them.
  const tops = [20, 130, 240], file = { left: 0, top: 100, width: 200, height: 300 };
  const withOver = (i: number) => { const at = tops[i]; return { room: { ...file, height: 400, added: [{ part: `P${i + 1}`, at, to: at + 100, size: 50, reach: i ? 35 : 1e4 }] }, tops: tops.map((t, n) => (n >= i ? t + 100 : t)) }; };
  it('in a bar stay by their own staff when another is put over a tab, whichever it is, and back', () => {
    for (const i of [0, 1, 2]) {
      const { room: more, tops: now } = withOver(i);
      tops.forEach((t, n) => { for (const by of [-18, -15, 0, 20, 45]) {
        expect(spotIn(spotFrom([60, 100 + t + by], file, true), more, true)[1], `over ${i}, staff ${n}, ${by}: lower key`).toBeCloseTo(100 + now[n] + by, -1);
        const d = spotFrom([60, 100 + now[n] + by], more, true);
        expect(Math.abs(spotIn(d, more, true)[1] - (100 + now[n] + by)), `${i} ${n} ${by}`).toBeLessThan(1);
        expect(Math.abs(spotIn(d, file, true)[1] - (100 + t + by)), `over ${i}, staff ${n}, ${by}: original key`).toBeLessThan(1);
      } });
    }
  });
  it('on the staff put there: there again in that key, and at the same place of the tab in the others', () => {
    for (const i of [0, 1, 2]) for (const by of [0, 20, 40]) {
      const { room: more } = withOver(i), y = 100 + tops[i] + by, d = spotFrom([60, y], more, true);
      expect(Math.abs(spotIn(d, more, true)[1] - y)).toBeLessThan(1);
      expect(Math.abs(spotIn(d, file, true)[1] - y)).toBeLessThan(1);
    }
  });
  it('whichever staves are put there, in one key and in the other: always by their own', () => {
    // Every mix of the three tabs, from every other: the one in the middle, only one over, only one under, all, none.
    const mixes = Array.from({ length: 8 }, (_, m) => [0, 1, 2].filter((i) => m & (1 << i)));
    const key = (mix: number[]) => {
      const over = (n: number) => mix.filter((i) => i < n).length * 100;
      const added = mix.map((i) => ({ part: `P${i + 1}`, at: tops[i] + over(i), to: tops[i] + over(i) + 100, size: 50, reach: i ? 35 : 1e4 }));
      return { room: { ...file, height: 300 + mix.length * 100, added }, notes: (n: number) => 100 + tops[n] + over(n), tab: (n: number) => 100 + tops[n] + over(n) + (mix.includes(n) ? 100 : 0) };
    };
    for (const a of mixes) for (const b of mixes) {
      const from = key(a), to = key(b);
      for (const n of [0, 1, 2]) for (const by of [-15, 0, 8, 20, 40]) {
        const what = `staff ${n}, ${by}, from [${a}] to [${b}]`;
        const y = spotIn(spotFrom([60, from.tab(n) + by], from.room, true), to.room, true)[1];
        expect(Math.abs(y - to.tab(n) - by), `tab: ${what}`).toBeLessThan(2);
        if (!a.includes(n)) continue;
        const on = spotIn(spotFrom([60, from.notes(n) + by], from.room, true), to.room, true)[1];
        expect(Math.abs(on - (b.includes(n) ? to.notes(n) : to.tab(n)) - by), `notes: ${what}`).toBeLessThan(2);
      }
    }
  });
  it('an app that reads only the place finds it by the tab, and a part’s id is read whole', () => {
    const { room: more } = withOver(1), odd = { ...more, added: more.added.map((s) => ({ ...s, part: 'P,2' })) };
    const d = spotFrom([60, 240], odd, true);
    expect(d.split(',').slice(0, 2).map(Number)).toEqual([0.3, expect.closeTo(140 / 300, 2)]);
    expect(Math.abs(spotIn(d, odd, true)[1] - 240)).toBeLessThan(1);
  });
});
