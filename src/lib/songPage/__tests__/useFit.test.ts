import { describe, expect, it } from 'vitest';
import { FIT, step } from '../useFit';
const run = (max: number, wideFrom = 99) => { let h = { key: '', lo: FIT.min, hi: FIT.max, size: FIT.min, done: false, none: false, wide: -1, again: 0 }, n = 0; while (!h.done && n++ < 20) h = step(h, h.size <= max, h.size >= wideFrom ? 2 : 0); return { ...h, n }; };
describe('fit a chart to the screen', () => {
  it('finds the largest size that fits', () => { for (let m = FIT.min; m <= FIT.max + 3; m++) { const r = run(m); expect(r.size).toBe(Math.min(m, FIT.max)); expect(r.none).toBe(false); expect(r.n).toBeLessThan(9); } });
  it('gives up when the smallest is too tall', () => expect(run(10).none).toBe(true));
  it('stops before chords leave their bar', () => expect(run(40, 25).size).toBe(24));
});
