import { describe, expect, it } from 'vitest';
import type { SongChart } from './ireal';
import { meterOf } from './meter';
import { barStarts, buildTimeline, playheadAt, startPlayhead } from './playhead';
import { audioCue } from './playSequence';
import {
  audioKey,
  barTempos,
  beatsToSegments,
  bpmAt,
  firstBarBpm,
  songTempo,
  msForBeats,
  normalizeBpm,
  parseTempoMap,
  sectionTempo,
  tempoMapFor,
  TEMPO_MAP_MAX_SEGMENTS,
} from './tempoMap';

const AUDIO = 'https://cdn.example.com/bands/b1/songs/hudson-line.mp3';
const map = (segments: { at: number; bpm: number }[]) => ({ v: 1, audio: audioKey(AUDIO), source: 'click', segments });

describe('tempo map: as stored (plan part T)', () => {
  it('keeps the segments in time order, each from `at` ms into the file at its BPM', () => {
    expect(parseTempoMap(map([{ at: 0, bpm: 120 }, { at: 8000, bpm: 92 }]))).toEqual({
      v: 1,
      audio: audioKey(AUDIO),
      source: 'click',
      segments: [{ at: 0, bpm: 120 }, { at: 8000, bpm: 92 }],
    });
  });

  it('drops bad segments and out-of-order ones; none left is no map', () => {
    expect(parseTempoMap(map([{ at: 0, bpm: 120 }, { at: -5, bpm: 90 }, { at: 100, bpm: 900 }, { at: 50, bpm: 'x' as unknown as number }, { at: 4000, bpm: 100 }, { at: 3000, bpm: 110 }]))?.segments).toEqual([
      { at: 0, bpm: 120 },
      { at: 4000, bpm: 100 },
    ]);
    expect(parseTempoMap(map([]))).toBeNull();
    expect(parseTempoMap({ v: 2, audio: 'x', segments: [{ at: 0, bpm: 120 }] })).toBeNull();
    expect(parseTempoMap(null)).toBeNull();
    expect(parseTempoMap('120')).toBeNull();
  });

  it(`at most ${TEMPO_MAP_MAX_SEGMENTS} segments`, () => {
    const many = Array.from({ length: TEMPO_MAP_MAX_SEGMENTS + 50 }, (_, i) => ({ at: i * 500, bpm: 120 }));
    expect(parseTempoMap(map(many))?.segments).toHaveLength(TEMPO_MAP_MAX_SEGMENTS);
  });

  it('belongs to one audio file: another track (a new upload) drops it', () => {
    expect(tempoMapFor(map([{ at: 0, bpm: 120 }]), AUDIO)?.segments).toHaveLength(1);
    // The same file behind another signed link (query string) is still the same file.
    expect(tempoMapFor(map([{ at: 0, bpm: 120 }]), `${AUDIO}?token=abc`)).not.toBeNull();
    expect(tempoMapFor(map([{ at: 0, bpm: 120 }]), 'https://cdn.example.com/bands/b1/songs/other.mp3')).toBeNull();
    expect(tempoMapFor(map([{ at: 0, bpm: 120 }]), null)).toBeNull();
  });
});

describe('tempo map: beats to segments', () => {
  it('a BPM counted like the song\'s: a click on every eighth of a 120 song is 120, not 240', () => {
    expect(normalizeBpm(240, 120)).toBe(120);
    expect(normalizeBpm(60, 120)).toBe(120);
    expect(normalizeBpm(92, 120)).toBe(92);
    // A dotted-quarter click (6/8 counted in eighths at 180): three times.
    expect(normalizeBpm(60, 180)).toBe(180);
  });

  it('steady clicks are one segment; a tempo change starts a new one at its first beat', () => {
    const beats = [...Array.from({ length: 16 }, (_, i) => 1000 + i * 500), ...Array.from({ length: 8 }, (_, i) => 9000 + i * (60000 / 92))];
    const seg = beatsToSegments(beats, 120);
    expect(seg).toHaveLength(2);
    expect(seg[0]).toEqual({ at: 1000, bpm: 120 });
    expect(seg[1].at).toBe(9000);
    expect(seg[1].bpm).toBeCloseTo(92, 1);
  });

  it('a few ms of jitter in the click is not a tempo change', () => {
    const beats = Array.from({ length: 32 }, (_, i) => i * 500 + (i % 2 ? 3 : -2));
    expect(beatsToSegments(beats, 120)).toHaveLength(1);
  });

  it('a fermata (one long beat) is its own short segment, then the tempo comes back', () => {
    const beats = [0, 500, 1000, 1500, 4000, 4500, 5000, 5500];
    const seg = beatsToSegments(beats, 120);
    expect(seg.map((s) => s.at)).toEqual([0, 1500, 4000]);
    expect(seg[1].bpm).toBeCloseTo(24, 0);
  });

  it('a ritardando: each beat slower, many segments, the time of each beat kept', () => {
    let t = 0;
    const beats = [t];
    for (let i = 0; i < 12; i++) beats.push((t += 500 * (1 + i * 0.05)));
    const seg = beatsToSegments(beats, 120);
    expect(seg.length).toBeGreaterThan(4);
    // Walking the map beat by beat lands on every clicked beat.
    beats.forEach((b, i) => expect(msForBeats(seg, 0, i)).toBeCloseTo(b, 0));
  });
});

describe('tempo map: walking it', () => {
  const seg = [{ at: 0, bpm: 120 }, { at: 8000, bpm: 60 }];
  it('beats after a point, across a change', () => {
    expect(msForBeats(seg, 0, 4)).toBe(2000);
    // Two beats at 120 (1 s) reach the change, two more at 60 (2 s).
    expect(msForBeats(seg, 7000, 4)).toBe(10000);
  });
  it('before the first segment: its tempo; after the last: the last', () => {
    expect(msForBeats(seg, -1000, 2)).toBe(0);
    expect(msForBeats(seg, 20000, 1)).toBe(21000);
  });
});

const chart = (sections: [string, string[]][], time = '4/4'): SongChart => ({
  v: 1,
  source: 'ireal',
  title: 'Hudson Line',
  time,
  sections: sections.map(([label, chords]) => ({ label, bars: chords.map((c) => ({ chords: [c] })) })),
});
const VCB = chart([
  ['Verse', ['C', 'F', 'G', 'C']],
  ['Chorus', ['F', 'G', 'C', 'C']],
  ['Bridge', ['Am', 'F', 'G', 'G']],
]);

describe('the playhead reads the tempo map (backing track)', () => {
  it('each bar lasts what the track plays: 4 bars at 120, then 92', () => {
    const tempos = barTempos(
      Array.from({ length: 6 }, () => meterOf('4/4')),
      [{ at: 2000, bpm: 120 }, { at: 10000, bpm: 92 }],
      120,
      2000,
    );
    expect(tempos.slice(0, 4)).toEqual([1, 1, 1, 1]);
    expect(tempos[4]).toBeCloseTo(92 / 120, 3);
  });

  it('a song with a track and a map: the timeline\'s bars follow it, and so does the playhead', () => {
    const tl = buildTimeline({ chart: VCB, bpm: 120, tempoMap: { segments: [{ at: 0, bpm: 120 }, { at: 16000, bpm: 92 }], firstDownbeatMs: 0 } })!;
    expect(tl.bars.slice(0, 8).every((b) => b.tempo == null || b.tempo === 1)).toBe(true);
    expect(tl.bars[8].tempo).toBeCloseTo(92 / 120, 3);
    const starts = barStarts(tl, 120);
    expect(starts[8]).toBe(16000);
    expect(starts[9] - starts[8]).toBeCloseTo((4 * 60000) / 92, 0);
    // 2 s into the Bridge at 92: still in its first bar (one bar is ~2.6 s).
    const state = startPlayhead({ from: 'lead', songId: 's1', bpm: 120, startAt: 0 });
    expect(playheadAt(tl, state, 18000).bar).toBe(8);
    expect(playheadAt(tl, state, 16000 + 2 * ((4 * 60000) / 92) + 10).bar).toBe(10);
  });

  it('the audio cue reads the same bar starts: Sync here on the Bridge seeks the file to 16 s', () => {
    const tl = buildTimeline({ chart: VCB, bpm: 120, tempoMap: { segments: [{ at: 0, bpm: 120 }, { at: 16000, bpm: 92 }], firstDownbeatMs: 0 } })!;
    const state = { ...startPlayhead({ from: 'lead', songId: 's1', bpm: 120, startAt: 50_000 }), bar: 8 };
    expect(audioCue(state, tl, { offset: 0 })).toEqual({ songId: 's1', zeroAt: 50_000 - 16000 });
  });

  it('the rehearsal speed slows the whole map alike', () => {
    const tl = buildTimeline({ chart: VCB, bpm: 120, tempoMap: { segments: [{ at: 0, bpm: 120 }, { at: 16000, bpm: 92 }], firstDownbeatMs: 0 } })!;
    expect(barStarts(tl, 60)[8]).toBe(32000);
  });

  it('arranged (no file plays): the map is not used', () => {
    const tl = buildTimeline({
      chart: VCB,
      bpm: 120,
      tempoMap: { segments: [{ at: 0, bpm: 120 }, { at: 16000, bpm: 92 }], firstDownbeatMs: 0 },
      arrangement: { v: 1, order: [{ at: 2, label: 'Bridge' }, { at: 0, label: 'Verse' }] },
    })!;
    expect(tl.bars.every((b) => b.tempo == null)).toBe(true);
  });
});

describe('the song\'s tempo as Stage reads it', () => {
  const seg = [{ at: 0, bpm: 100 }, { at: 9600, bpm: 120 }];
  it('only for the file it was made from', () => {
    expect(songTempo({ tempoMap: map(seg), audio: AUDIO, firstDownbeatMs: 1200 })).toEqual({ segments: seg, firstDownbeatMs: 1200 });
    expect(songTempo({ tempoMap: map(seg), audio: 'https://cdn.example.com/other.mp3' })).toBeNull();
    expect(songTempo({ audio: AUDIO })).toBeNull();
  });
  it('the BPM at a point of the file', () => {
    expect(bpmAt(seg, 0)).toBe(100);
    expect(bpmAt(seg, 9600)).toBe(120);
    expect(bpmAt(seg, -50)).toBe(100);
  });
  it('the count-in runs at bar 1\'s tempo: the map\'s, a first section\'s "= 92", else the song\'s', () => {
    expect(firstBarBpm({ bpm: 120, tempoMap: map(seg), audio: AUDIO, firstDownbeatMs: 0 }, { marks: true })).toBe(100);
    expect(firstBarBpm({ bpm: 120, chart: chart([['Intro = 92', ['C']], ['Verse', ['F']]]) }, { marks: true })).toBe(92);
    expect(firstBarBpm({ bpm: 120, chart: chart([['Intro = 92', ['C']], ['Verse', ['F']]]) }, { marks: false })).toBe(120);
    expect(firstBarBpm({ bpm: 120 }, { marks: true })).toBe(120);
    expect(firstBarBpm({ bpm: null }, { marks: true })).toBeNull();
  });
});

describe('songs without a track: a tempo per section in the chart ("Bridge = 92")', () => {
  it('reads "= 92", "♩=92", "@ 92" and "(92 bpm)" in a section name', () => {
    expect(sectionTempo('Bridge = 92')).toBe(92);
    expect(sectionTempo('Bridge ♩=92')).toBe(92);
    expect(sectionTempo('Outro @ 70')).toBe(70);
    expect(sectionTempo('Intro (92 bpm)')).toBe(92);
    expect(sectionTempo('Verse 2')).toBeNull();
    expect(sectionTempo('Chorus x2')).toBeNull();
    expect(sectionTempo('Bridge = 900')).toBeNull();
    expect(sectionTempo(null)).toBeNull();
  });

  it('the marked section plays at its tempo, the others at the song\'s', () => {
    const marked = chart([
      ['Verse', ['C', 'F']],
      ['Bridge = 60', ['Am', 'F']],
      ['Chorus', ['G', 'C']],
    ]);
    const tl = buildTimeline({ chart: marked, bpm: 120, tempoMarks: true })!;
    expect(tl.bars.map((b) => b.tempo ?? 1)).toEqual([1, 1, 0.5, 0.5, 1, 1]);
    const starts = barStarts(tl, 120);
    expect(starts[4] - starts[2]).toBe(2 * 4000);
    // Live v2 off: the marks are only words in the name, as before.
    expect(buildTimeline({ chart: marked, bpm: 120 })!.bars.every((b) => b.tempo == null)).toBe(true);
  });

  it('the lyrics\' own sections can carry it too: [Bridge = 60]', () => {
    const tl = buildTimeline({ lyrics: '[Verse]\nRiver up the line\n\n[Bridge = 60]\nSlow down here', bpm: 120, tempoMarks: true })!;
    expect(tl.bars.map((b) => b.tempo ?? 1)).toEqual([1, 1, 0.5, 0.5]);
  });

  it('a song with no marks and no map: the timeline is as before', () => {
    const plain = buildTimeline({ chart: VCB, bpm: 120 })!;
    expect(plain.bars.every((b) => b.tempo == null)).toBe(true);
  });
});
