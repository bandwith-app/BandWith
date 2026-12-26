// The bar being followed has the same name in a chart written out in full (writtenOut) and in the timeline that Practice, Live and the song page play.
import { describe, expect, it } from 'vitest';
import { barForCell, followContext, playedCell } from '@/lib/followTempo';
import type { ChartBar, SongChart } from '@/lib/ireal';
import { buildTimeline } from '@/lib/playhead';
import { writtenOut } from '../play';

const bar = (chords: string, over: Partial<ChartBar> = {}): ChartBar => ({ chords: chords.split('+'), ...over });
const chart = (...sections: ChartBar[][]): SongChart => ({ v: 1, source: 'ireal', title: 'x', time: '4/4', sections: sections.map((bars, i) => ({ label: `P${i}`, bars })) });
const CHARTS: Record<string, SongChart> = {
  'no signs': chart([bar('C'), bar('F')], [bar('G')]),
  'two endings': chart([bar('G', { repeatStart: true }), bar('D'), bar('E-', { ending: 1, repeatEnd: true }), bar('A-', { ending: 2 })], [bar('C')]),
  'one bar four times': chart([bar('C', { repeatStart: true, repeatEnd: true, text: '4x' })], [bar('F')]),
  'D.S. al Coda': chart([bar('C')], [bar('F', { segno: true }), bar('G', { coda: true })], [bar('A-', { text: 'D.S. al Coda' })], [bar('E-', { coda: true })]),
  'D.C. al Fine': chart([bar('C'), bar('F', { text: 'Fine' })], [bar('G', { text: 'D.C. al Fine' })]),
};

describe('a chart written out in full', () => {
  it.each(Object.entries(CHARTS))('%s: bar after bar, the names are those of what plays', (_, c) => {
    const timeline = buildTimeline({ chart: c, bpm: 120 } as never)!;
    const all = writtenOut(c).cells.flat();
    expect(timeline.bars.map((_b, i) => playedCell(timeline, i))).toEqual(all);
    const ctx = followContext(timeline, null);
    all.forEach((name, i) => {
      const [s, b, n] = name.split(':').map(Number);
      expect(barForCell(ctx, s, b, 0, n ?? 1)).toBe(i);
    });
  });
  it('the chord to play now is at its last time, the next one at the time to come', () => {
    const timeline = buildTimeline({ chart: CHARTS['two endings'], bpm: 120 } as never)!;
    expect(playedCell(timeline, 4, '0:1', -1)).toBe('0:1:2');
    expect(playedCell(timeline, 4, '0:0', -1)).toBe('0:0:2');
    expect(playedCell(timeline, 1, '0:0', 1)).toBe('0:0:2');
    expect(playedCell(timeline, 2, '0:0', -1)).toBe('0:0:2');
  });
});
