import { describe, expect, it } from 'vitest';
import { canDraw, layLine, share, songShape } from '../songShape';

const chart = (sections: [string, number][]) => ({ v: 1, source: 'ireal', title: 'A', sections: sections.map(([label, n]) => ({ label, bars: Array.from({ length: n }, () => ({ chords: ['C'] })) })) });

describe('songShape: only what the band wrote', () => {
  it('takes the sections of the chart, as long as their bars', () => {
    expect(songShape({ chord_chart: chart([['Intro', 4], ['Verse', 16], ['Chorus', 8]]) })).toEqual([
      { name: 'Intro', size: 4 },
      { name: 'Verse', size: 16 },
      { name: 'Chorus', size: 8 },
    ]);
  });
  it('without a chart, the headings of the lyrics', () => {
    const shape = songShape({ lyrics: '[Verse 1]\none\ntwo\n\n[Chorus]\nthree' });
    expect(shape?.map((s) => [s.name, s.size])).toEqual([['Verse 1', 2], ['Chorus', 1]]);
  });
  it('has no shape when nothing names its parts', () => {
    expect(songShape({ lyrics: 'one\ntwo\n\nthree' })).toBeNull();
    expect(songShape({ chord_chart: chart([['Verse', 16]]) })).toBeNull();
    expect(songShape(null)).toBeNull();
  });
});

describe('layLine: songs on a line, true to their length', () => {
  it('shares every column, each song at least one', () => {
    expect(share([100, 100, 200], 40)).toEqual([10, 10, 20]);
    const many = share(Array.from({ length: 30 }, (_, i) => i + 1), 40);
    expect(many.reduce((a, b) => a + b, 0)).toBe(40);
    expect(Math.min(...many)).toBeGreaterThanOrEqual(1);
  });
  it('a set half as long as the other is a line half as long', () => {
    const end = (l: ReturnType<typeof layLine>) => l[l.length - 1].at + l[l.length - 1].cols;
    expect(end(layLine([200, 200], 400, 60))).toBe(60);
    expect(end(layLine([200, 200], 800, 60))).toBe(30);
  });
  it('a song with no length is there, one column wide', () => {
    expect(layLine([200, 0], 0, 40).map((l) => l.cols)[1]).toBe(1);
  });
  it('is no time line when lengths are missing: the songs are counted instead', () => {
    const of = (known: number, all: number) => Array.from({ length: all }, (_, i) => ({ seconds: i < known ? 200 : 0 }));
    expect(canDraw(of(12, 12))).toBe(true);
    expect(canDraw(of(11, 12))).toBe(true);
    expect(canDraw(of(3, 12))).toBe(false);
    expect(canDraw(of(0, 1))).toBe(false);
    expect(canDraw([])).toBe(false);
  });
  it('never leaves a song out of a long set', () => {
    const drawn = layLine(Array.from({ length: 45 }, () => 180), 0, 135);
    expect(drawn).toHaveLength(45);
    expect(drawn[44].at + drawn[44].cols).toBeLessThanOrEqual(135);
  });
});
