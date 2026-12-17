/**
 * From a confirmed tempo and first downbeat to the analyzer's beat edges, and
 * from the musician's reviewed cells to a SongChart v1 (source
 * 'audio-analysis'): complete 4/4 bars only, no key, no sections invented.
 */
import { describe, it, expect } from 'vitest';
import { beatEdges, cellsToChart, unresolved, type Cell } from './grid';
import { barSlots } from '@/lib/chordSync';
import { meterOf } from '@/lib/meter';
import { transposeChart } from '@/lib/transpose';

describe('beatEdges', () => {
  it('quarter-note edges from the first downbeat, complete bars only, without drift', () => {
    // 120 BPM: 500 ms a beat; 10.3 s of audio from a downbeat at 0.8 s → 4 bars (8 s), 1.5 s left out after.
    const r = beatEdges({ downbeatMs: 800, bpm: 120, durationMs: 10_300 });
    expect(r.edgesMs).toHaveLength(17);
    expect(r.edgesMs[0]).toBe(800);
    expect(r.edgesMs[16]).toBe(8800);
    expect(r.leftOut).toEqual({ beforeMs: 800, afterMs: 1500 });
    // 97 BPM: each edge from t0 + i * 60000 / bpm, not added up.
    const odd = beatEdges({ downbeatMs: 0, bpm: 97, durationMs: 60_000 });
    expect(odd.edgesMs[48]).toBeCloseTo((48 * 60000) / 97, 6);
  });

  it('caps at 240 beats and refuses a tempo outside 40–240 or no full bar', () => {
    expect(beatEdges({ downbeatMs: 0, bpm: 240, durationMs: 60_000 }).edgesMs).toHaveLength(241);
    expect(beatEdges({ downbeatMs: 0, bpm: 30, durationMs: 60_000 }).edgesMs).toEqual([]);
    expect(beatEdges({ downbeatMs: 0, bpm: 250, durationMs: 60_000 }).edgesMs).toEqual([]);
    const short = beatEdges({ downbeatMs: 500, bpm: 60, durationMs: 3_000 });
    expect(short.edgesMs).toEqual([]);
    expect(short.leftOut).toEqual({ beforeMs: 500, afterMs: 2500 });
  });
});

const cells = (tokens: (string | null)[]): Cell[] =>
  tokens.map((token, i) => ({ fromMs: i * 500, toMs: (i + 1) * 500, state: token ? 'candidate' : 'uncertain', token, margin: 0.2 }));

describe('cellsToChart', () => {
  it('four tokens a bar, the chord written again at each bar, "/" for the same chord in a bar', () => {
    const chart = cellsToChart(cells(['C', 'C', 'A-', 'A-', 'A-', 'F', 'F', 'G']), { title: 'Bleecker Street' });
    expect(chart).toMatchObject({ v: 1, source: 'audio-analysis', title: 'Bleecker Street', time: '4/4' });
    expect(chart.key).toBeUndefined();
    expect(chart.sections).toEqual([
      { label: null, bars: [{ chords: ['C', '/', 'A-', '/'] }, { chords: ['A-', 'F', '/', 'G'] }] },
    ]);
    // Placed on the beats, and transposable, like any chart.
    expect(barSlots(chart.sections[0].bars[0].chords, meterOf('4/4')).map((s) => s.chord)).toEqual(['C', 'A-']);
    expect(transposeChart(chart, 2).sections[0].bars[1].chords).toEqual(['B-', 'G', '/', 'A']);
  });

  it('no chord is a chord of its own; cells left open block the chart', () => {
    const c = cells(['C', 'N.C.', 'N.C.', 'G']);
    expect(cellsToChart(c, { title: 'x' }).sections[0].bars[0].chords).toEqual(['C', 'N.C.', '/', 'G']);
    const open = cells(['C', null, 'G', 'G']);
    expect(unresolved(open)).toEqual([1]);
    expect(() => cellsToChart(open, { title: 'x' })).toThrow(/unresolved/);
    expect(() => cellsToChart(cells(['C', 'C', 'C']), { title: 'x' })).toThrow(/bars/);
  });
});
