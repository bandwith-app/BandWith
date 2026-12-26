import { describe, expect, it } from 'vitest';
import { chartChanges } from '../chartChanges';

const bar = (...chords: string[]) => ({ chords });
const chart = (...sections: [string, ReturnType<typeof bar>[]][]) => ({ sections: sections.map(([label, bars]) => ({ label, bars })) }) as never;
const got = (a: never, b: never) => {
  const { from, to, bars } = chartChanges(a, b);
  return { from: [...from], to: [...to], bars };
};
const band = chart(['A', [bar('G'), bar('D'), bar('Em'), bar('C')]], ['B', [bar('C'), bar('D')]]);

describe('chartChanges', () => {
  it('a bar changed is marked in both', () => expect(got(band, chart(['A', [bar('G'), bar('D'), bar('Em'), bar('C', 'Am7')]], ['B', [bar('C'), bar('D')]]))).toEqual({ from: ['0:3'], to: ['0:3'], bars: 1 }));
  it('a bar more moves the others without marking them', () => expect(got(band, chart(['A', [bar('G'), bar('G'), bar('D'), bar('Em'), bar('C')]], ['B', [bar('C'), bar('D')]])).bars).toBe(1));
  it('a section taken away', () => expect(got(band, chart(['A', [bar('G'), bar('D'), bar('Em'), bar('C')]])).from).toEqual(['1:0', '1:1']));
  it('keys in another order are the same bar, a word inside one is not', () => {
    const one = (b: object) => ({ sections: [{ label: 'A', bars: [b] }] }) as never;
    expect(got(one({ chords: ['G'], times: { 1: 'Stop' }, ending: 1 }), one({ ending: 1, times: { 1: 'Stop' }, chords: ['G'] })).bars).toBe(0);
    expect(got(one({ chords: ['G'], times: { 1: 'Stop' } }), one({ chords: ['G'], times: { 1: 'Go' } })).bars).toBe(1);
  });
  it('only a heading, the same, none or a broken one: no bars to mark', () => {
    expect(got(band, chart(['Verse', [bar('G'), bar('D'), bar('Em'), bar('C')]], ['B', [bar('C'), bar('D')]])).bars).toBe(0);
    for (const other of [band, null, { sections: 'x' }]) expect(got(band, other as never).bars).toBe(0);
  });
});
