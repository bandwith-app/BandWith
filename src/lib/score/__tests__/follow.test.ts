import { describe, expect, it } from 'vitest';
import { barNumbers, cellOfBar, scoreLetters } from '@/app/components/score/ScoreJump';
import { buildTimeline, canFollow } from '@/lib/playhead';
import type { SongChart } from '@/lib/ireal';
import type { SongScore } from '../store';
import { followedForm, withScore } from '../stage';

const bars = (n: number, chord?: string) => Array.from({ length: n }, () => ({ chords: chord ? [chord] : [] }));
const chart = (chord?: string) => ({ v: 1, source: 'musicxml', time: '4/4', sections: [{ label: 'A', bars: bars(4, chord) }, { label: 'B', bars: bars(2, chord) }] }) as unknown as SongChart;
const form = { chart: chart(), measures: [1, 2, 3, 4, 5, 6] };
const score = { songId: 's', form, players: {}, parts: [] } as unknown as SongScore;

describe('a song with nothing but its score', () => {
  it('follows the bars of the score', () => {
    const song = { bpm: 92, lyrics: null, chart: null, form: form.chart };
    expect(canFollow(song)).toBe(true);
    expect(buildTimeline(song)!.bars).toHaveLength(6);
    expect(buildTimeline(song)!.sections.map((s) => s.length)).toEqual([4, 2]);
    expect(canFollow({ bpm: 92, lyrics: null, chart: null })).toBe(false);
  });
  it('never takes the place of the song’s own chart or words', () => {
    const own = { ...chart('C'), sections: [{ label: 'Verse', bars: bars(8, 'C') }] } as unknown as SongChart;
    expect(buildTimeline({ bpm: 92, chart: own, form: form.chart })!.bars).toHaveLength(8);
    const words = '[Verse]\nCity asleep';
    expect(buildTimeline({ bpm: 92, lyrics: words, form: form.chart, durationSeconds: 60 })!.source).toBe('lyrics');
  });
  it('lights only the bars that are the song’s', () => {
    expect(followedForm(score, {})).toBe(form);
    expect(followedForm(score, { chart: chart('C') })).toBe(form);
    expect(followedForm(score, { chart: { ...chart('C'), sections: [{ label: 'A', bars: bars(9, 'C') }] } as unknown as SongChart })).toBeNull();
    expect(followedForm(score, { lyrics: 'City asleep' })).toBeNull();
    expect(followedForm({ ...score, form: null }, {})).toBeNull();
  });
  it('comes with the song only when it has one', () => {
    const song = { songId: 's' };
    expect(withScore(song, new Map([['s', score]]))).toMatchObject({ digital: score, form: form.chart });
    expect(withScore(song, new Map())).toBe(song);
  });
});

describe('take everyone to a bar', () => {
  it('has the letters of the score, also when the song’s own chart has none', () => {
    const plain = { ...chart('C'), sections: [{ label: null, bars: bars(6, 'C') }] } as unknown as SongChart;
    expect(scoreLetters(form, followedForm(score, { chart: plain })!)).toEqual([{ label: 'A', cell: '0:0' }, { label: 'B', cell: '0:4' }]);
    expect(scoreLetters(form, form)).toEqual([{ label: 'A', cell: '0:0' }, { label: 'B', cell: '1:0' }]);
  });
  // A pickup (bar 0), then bars 1 to 6; a second part is not counted again.
  const part = (id: string) => `<part id="${id}">${[0, 1, 2, 3, 4, 5, 6].map((n) => `<measure ${n === 0 ? 'implicit="yes" ' : ''}number="${n}"/>`).join('')}</part>`;
  const xml = `<score-partwise><part-list><score-part id="P1"/></part-list>${part('P1')}${part('P2')}</score-partwise>`;
  it('goes by the numbers printed in the score', () => {
    const numbers = barNumbers(xml);
    expect(numbers).toEqual(['0', '1', '2', '3', '4', '5', '6']);
    expect(cellOfBar(form, numbers, '1')).toBe('0:0');
    expect(cellOfBar(form, numbers, '05')).toBe('1:0');
    expect(cellOfBar(form, numbers, '40')).toBeNull();
    expect(cellOfBar(form, numbers, '0')).toBeNull();
    expect(barNumbers(xml.replace(/number="(\d)"/g, "number='$1'"))).toEqual(numbers);
  });
});
