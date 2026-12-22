/**
 * Case 68 (12-20 feedback, K708B): the count-in counts at the tempo the song
 * really starts at. A song at 120 with an intro marked "= 60", left out of
 * the order, counted in at 60 (a beat every second), then the verse came in
 * at 120: the band started at the wrong speed.
 */
import { describe, expect, it } from 'vitest';
import { firstBarBpm } from '../tempoMap';
import { buildTimeline, barStarts } from '../playhead';
import type { SongChart } from '../ireal';

const bar = (c: string) => ({ chords: [c] });
const CHART: SongChart = {
  v: 1,
  source: 'ireal',
  title: 'Ferry Lights',
  time: '4/4',
  sections: [
    { label: 'Intro = 60', bars: [bar('G'), bar('G')] },
    { label: 'Verse', bars: [bar('C'), bar('D'), bar('C'), bar('D')] },
  ],
};
const SKIP_INTRO = { v: 1, order: [{ at: 1, label: 'Verse' }] };

describe('68 the count-in follows the tempo playback starts at', () => {
  it('the intro is left out of the order: the count-in is at the song tempo, as the first bar played', () => {
    const tl = buildTimeline({ chart: CHART, bpm: 120, arrangement: SKIP_INTRO, tempoMarks: true });
    // The first bar played is the verse's: 2 s at 120 (4 beats of 500 ms).
    expect(barStarts(tl!, 120)[1]).toBe(2000);
    expect(firstBarBpm({ chart: CHART, bpm: 120, arrangement: SKIP_INTRO }, { marks: true })).toBe(120);
  });

  it('the intro is played: the count-in is at its own tempo (60), as before', () => {
    expect(firstBarBpm({ chart: CHART, bpm: 120 }, { marks: true })).toBe(60);
    expect(firstBarBpm({ chart: CHART, bpm: 120, arrangement: { v: 1, full: true } }, { marks: true })).toBe(60);
  });

  it('an order that starts on a marked section counts at that section’s mark', () => {
    const chart: SongChart = { ...CHART, sections: [...CHART.sections, { label: 'Bridge = 92', bars: [bar('F')] }] };
    expect(firstBarBpm({ chart, bpm: 120, arrangement: { v: 1, order: [{ at: 2, label: 'Bridge = 92' }, { at: 1, label: 'Verse' }] } }, { marks: true })).toBe(92);
  });
});
