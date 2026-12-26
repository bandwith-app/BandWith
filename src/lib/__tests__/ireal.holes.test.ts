// Charts saved with holes in them ({ bars: [{}] }): filled in once, where the app opens them.
import { describe, expect, it } from 'vitest';
import { BROKEN_CHARTS } from '@/lib/__fixtures__/brokenCharts';
import { asSongChart, hasHoles, wholeChart, type SongChart } from '@/lib/ireal';
import { buildTimeline } from '@/lib/playhead';
import { playableChart } from '@/lib/practiceFollow';
import { songFromRow } from '@/lib/livePack';
import { draftChanges, draftOf } from '@/lib/songDraft';
import type { Song } from '@/lib/services/songs';
import { openMarks } from '@/lib/songPage/bandMarks';
import { hasPhrases, hasSigns, withoutPhrases, withoutSigns } from '@/lib/songPage/charts';
import { hasRoad, orderOf, playOut, writtenOut } from '@/lib/songPage/play';
import { songMeter } from '@/lib/meter';
import { songShape } from '@/lib/songShape';
import { transposeChart } from '@/lib/transpose';

const LYRICS = '# Verse\n[C]Ferry lights across the [G]water\n[F]Fading slow';
const whole = { v: 1, source: 'ireal', title: 'Canal Street', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: [], cue: 'Stop' }] }] } as unknown as SongChart;

describe('a whole chart', () => {
  it('is the same object, and followed', () => {
    expect(asSongChart(whole)).toBe(whole);
    expect(hasHoles(whole)).toBe(false);
    expect(playableChart(whole)).toBe(whole);
    expect(buildTimeline({ chart: whole, bpm: 120, lyrics: LYRICS })?.source).toBe('chart');
  });
});

describe.each(BROKEN_CHARTS)('%s', (_n, stored) => {
  const asStored = JSON.stringify(stored);
  it('every section has its bars and every bar its chords, each in its place; what is stored is not touched', () => {
    const c = asSongChart(stored)!;
    expect(c.sections).toHaveLength((stored.sections as unknown[]).length);
    for (const [i, s] of c.sections.entries()) {
      const was = (stored.sections as ({ bars?: unknown[] } | null)[])[i]?.bars;
      expect(s.bars).toHaveLength(was?.length ?? 0);
      for (const b of s.bars) expect(b.chords.every((x) => typeof x === 'string')).toBe(true);
    }
    expect(JSON.stringify(stored)).toBe(asStored);
    // Drawn again and again: the same copy, once.
    expect(asSongChart(stored)).toBe(c);
    expect(wholeChart(c)).toBe(c);
  });
  it('everything that reads bars can read it', () => {
    const c = asSongChart(stored)!;
    expect(() => [hasSigns(c), hasPhrases(c), withoutSigns(c), withoutPhrases(c), hasRoad(c), playOut(c), writtenOut(c), orderOf(c), transposeChart(c, 2), songMeter({ chart: c }), songShape({ chord_chart: stored, lyrics: LYRICS })]).not.toThrow();
  });
  it('Live and Practice follow the lyrics, not its bars', () => {
    const live = songFromRow({ id: 'r1', song: { title: 'Ferry Lights', lyrics: LYRICS, chord_chart: stored } }, '');
    const alone = buildTimeline({ lyrics: LYRICS, bpm: 120 });
    for (const chart of [live.chart, stored as unknown as SongChart]) {
      expect(playableChart(chart)).toBeNull();
      expect(buildTimeline({ chart, lyrics: LYRICS, bpm: 120 })).toEqual(alone);
    }
  });
  it('the signs an older app dropped go back on its bars, still not followed', () => {
    const { chart } = openMarks({ chord_chart: { ...stored, sections: [...(stored.sections as unknown[]), { label: 'Bridge', bars: [{ chords: ['Am'] }] }] }, band_marks: { bars: [{ s: 'Bridge', o: 0, b: 0, cue: 'Build' }] } });
    expect(hasHoles(chart!)).toBe(true);
  });
  it('the editor: nothing to save until the chart itself is changed', () => {
    const song = { id: 's1', title: 'Ferry Lights', lyrics: LYRICS, chord_chart: stored, status: 'ready' } as unknown as Song;
    expect(draftChanges(song, draftOf(song))).toEqual({});
    expect(draftChanges(song, { ...draftOf(song), title: 'Ferry Lights 2' })).not.toHaveProperty('chord_chart');
  });
});
