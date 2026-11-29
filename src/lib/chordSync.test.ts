import { describe, expect, it } from 'vitest';
import { meterOf } from './meter';
import { buildTimeline, playheadAt, startPlayhead } from './playhead';
import { followContext } from './followTempo';
import { barSlots, buildChordSync, chordFrame, lineChords, ANTICIPATION_BEATS } from './chordSync';
import type { SongChart } from './ireal';
import { lyricsHash } from './lineTiming';

const m44 = meterOf('4/4');

describe('chords in a bar: where each one starts (plan L3)', () => {
  it('one chord takes the bar', () => {
    expect(barSlots(['C'], m44)).toEqual([{ chord: 'C', i: 0, tick: 0, len: 4 }]);
  });

  it('two chords in 4/4 split the bar evenly: beats 1 and 3', () => {
    expect(barSlots(['C', 'F'], m44)).toEqual([
      { chord: 'C', i: 0, tick: 0, len: 2 },
      { chord: 'F', i: 1, tick: 2, len: 2 },
    ]);
  });

  it('"/" is the same chord on the next beat: C / F / = beats 1 and 3', () => {
    expect(barSlots(['C', '/', 'F', '/'], m44)).toEqual([
      { chord: 'C', i: 0, tick: 0, len: 2 },
      { chord: 'F', i: 2, tick: 2, len: 2 },
    ]);
  });

  it('three chords in 4/4: the first gets two beats (1, 3, 4)', () => {
    expect(barSlots(['C', 'F', 'G'], m44).map((s) => s.tick)).toEqual([0, 2, 3]);
  });

  it('6/8: two chords on the two counted beats', () => {
    expect(barSlots(['C', 'G'], meterOf('6/8')).map((s) => s.tick)).toEqual([0, 3]);
  });

  it('more chords than beats: evenly on the ticks', () => {
    expect(barSlots(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'], m44).map((s) => s.tick)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]);
  });

  it('a bar starting with "/" keeps the chord before it; N.C. is a chord change', () => {
    expect(barSlots(['/', 'F'], m44)).toEqual([{ chord: 'F', i: 1, tick: 2, len: 2 }]);
    expect(barSlots(['N.C.'], m44)).toEqual([{ chord: 'N.C.', i: 0, tick: 0, len: 4 }]);
    expect(barSlots([], m44)).toEqual([]);
  });
});

describe('inline chords in a lyric line', () => {
  it('each chord at its place in the words', () => {
    const c = lineChords('[C]Walking down to [F]Canal Street');
    expect(c.map((x) => x.chord)).toEqual(['C', 'F']);
    expect(c[0].frac).toBe(0);
    expect(c[1].frac).toBeCloseTo(16 / 28, 5);
    expect(c.map((x) => x.k)).toEqual([0, 1]);
  });

  it('voice markers are not words; a line of chords only spreads them evenly', () => {
    expect(lineChords('{bv}[Am]ooh{/bv} [G]yeah').map((x) => x.chord)).toEqual(['Am', 'G']);
    expect(lineChords('[C][F][G]').map((x) => x.frac)).toEqual([0, 1 / 3, 2 / 3]);
    expect(lineChords('no chords here')).toEqual([]);
  });
});

// 4/4 at 120: a bar is 2 s, a beat 0.5 s. Verse (4 bars, two lines) · Chorus (2 bars, two lines).
const chart: SongChart = {
  v: 1,
  source: 'ireal',
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F', 'G'] }, { chords: ['%'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G', '/', '/', 'C'] }] },
  ],
};
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on [C]tight';

const setup = () => {
  const timeline = buildTimeline({ chart, lyrics, bpm: 120 })!;
  const ctx = followContext(timeline, lyrics);
  const sync = buildChordSync(ctx, chart, lyrics);
  const head = startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: 0 });
  const at = (ms: number) => playheadAt(timeline, head, ms);
  return { timeline, ctx, sync, at };
};

describe('the chart, played out: one event per chord change', () => {
  it('keys point at the drawn chord ("section:bar:token"), a repeat sign at its cell', () => {
    const { sync } = setup();
    expect(sync.chart.map((e) => [e.chord, e.tick, e.key])).toEqual([
      ['C', 0, '0:0:0'],
      ['F', 4, '0:1:0'],
      ['G', 6, '0:1:1'],
      // "%": the bar before again, drawn as one sign: the cell is lit.
      ['F', 8, '0:2'],
      ['G', 10, '0:2'],
      ['C', 12, '0:3:0'],
      ['F', 16, '1:0:0'],
      ['G', 20, '1:1:0'],
      ['C', 23, '1:1:3'],
    ]);
  });
});

describe('the chord to play now, and the next one', () => {
  it('quantized to the beat: the chord changes exactly on its beat, not at the bar line', () => {
    const { sync, at } = setup();
    // Bar 2 (F G): beat 2 is still F, beat 3 is G.
    expect(chordFrame(sync.chart, sync, at(2_000 + 999), { anticipation: 0 }).now?.key).toBe('0:1:0');
    expect(chordFrame(sync.chart, sync, at(2_000 + 1_000), { anticipation: 0 }).now?.key).toBe('0:1:1');
  });

  it('the next chord and the beats left to it', () => {
    const { sync, at } = setup();
    const f = chordFrame(sync.chart, sync, at(100), { anticipation: 0 });
    expect(f.now?.chord).toBe('C');
    expect(f.next).toMatchObject({ chord: 'F', key: '0:1:0', beatsLeft: 4 });
    expect(chordFrame(sync.chart, sync, at(1_600), { anticipation: 0 }).next?.beatsLeft).toBe(1);
  });

  it('anticipation: the next chord lights half a beat early (adjustable: off / ½ / 1 beat)', () => {
    const { sync, at } = setup();
    expect(ANTICIPATION_BEATS).toEqual({ off: 0, half: 0.5, one: 1 });
    // 0.2 beats before F.
    expect(chordFrame(sync.chart, sync, at(1_900), { anticipation: 0.5 }).anticipate).toBe(true);
    // 0.6 beats before F.
    expect(chordFrame(sync.chart, sync, at(1_700), { anticipation: 0.5 }).anticipate).toBe(false);
    expect(chordFrame(sync.chart, sync, at(1_700), { anticipation: 1 }).anticipate).toBe(true);
    expect(chordFrame(sync.chart, sync, at(1_900), { anticipation: 0 }).anticipate).toBe(false);
  });

  it('"change": the next chord with another name (a repeated C is not a change)', () => {
    const { sync, at } = setup();
    // Bar 4 is C, then Chorus F.
    const f = chordFrame(sync.chart, sync, at(6_100), { anticipation: 0 });
    expect(f.now?.chord).toBe('C');
    expect(f.change).toMatchObject({ chord: 'F', beatsLeft: 4 });
  });

  it('the outline goes where NEXT points: a repeated chord is not outlined, the change is (anticipateChange)', () => {
    const { sync, at } = setup();
    // C on beat 1, C again on beat 3 (a new lyric line), F on bar 2.
    const events = [
      { chord: 'C', tick: 0, end: 2, key: '0:0:0' },
      { chord: 'C', tick: 2, end: 4, key: '0:1:0' },
      { chord: 'F', tick: 4, end: 8, key: '0:2:0' },
    ];
    // Just before the second C: the next token is near, the next change is not.
    const before = chordFrame(events, sync, at(900), { anticipation: 0.5 });
    expect(before.anticipate).toBe(true);
    expect(before.anticipateChange).toBe(false);
    expect(before.change).toMatchObject({ chord: 'F', key: '0:2:0' });
    // Just before F: NEXT and the outline are the same chord.
    const near = chordFrame(events, sync, at(1_900), { anticipation: 0.5 });
    expect(near.anticipateChange).toBe(true);
    expect(near.change?.key).toBe('0:2:0');
  });

  it('before bar 1: no chord yet, the first one is next; after the end: nothing', () => {
    const { sync, timeline } = setup();
    const head = startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: 10_000 });
    const before = chordFrame(sync.chart, sync, playheadAt(timeline, head, 9_000), { anticipation: 0.5 });
    expect(before.now).toBeNull();
    expect(before.next?.chord).toBe('C');
    const done = chordFrame(sync.chart, sync, playheadAt(timeline, head, 60_000), { anticipation: 0.5 });
    expect(done).toEqual({ now: null, next: null, change: null, anticipate: false, anticipateChange: false });
  });
});

describe('inline chords on the lyric lines', () => {
  it('each chord gets a beat inside its line\'s time ("line:chord" keys)', () => {
    const { sync } = setup();
    // Line 1 spans bars 0–2 (8 beats); F sits 16/28 into the words → 4.57 beats → beat 5.
    expect(sync.lyric.map((e) => [e.chord, e.tick, e.key])).toEqual([
      ['C', 0, '0:0:0'],
      ['F', 5, '0:0:1'],
      ['G', 8, '0:1:0'],
      // 20/24 into line 2 (bars 2–4) → 6.67 beats in → beat 15.
      ['C', 15, '0:1:1'],
      ['F', 16, '1:0:0'],
      ['G', 20, '1:1:0'],
      ['C', 22, '1:1:1'],
    ]);
  });

  it('the chord token now and the next one, in the lit line', () => {
    const { sync, at } = setup();
    const f = chordFrame(sync.lyric, sync, at(2_600), { anticipation: 0.5 });
    expect(f.now?.key).toBe('0:0:1');
    expect(f.next?.key).toBe('0:1:0');
  });

  it('an exact "Sync lines" timing moves the chords with the lines', () => {
    // Line 2 starts on beat 7 (tick 6): line 1 is 6 beats long, its F lands on beat 4 (tick 3).
    const tl = buildTimeline({ chart, lyrics, bpm: 120, lineTiming: { v: 1, hash: lyricsHash(lyrics), at: [0, 6, 16, 20], mode: 'tap' } })!;
    expect(tl.timedLines).toBe(true);
    const s = buildChordSync(followContext(tl, lyrics), chart, lyrics);
    expect(s.lyric.slice(0, 3).map((e) => [e.chord, e.tick])).toEqual([
      ['C', 0],
      ['F', 3],
      ['G', 6],
    ]);
  });

  it('a section played again with no lines of its own reads the first time through', () => {
    const twice: SongChart = { ...chart, sections: [...chart.sections, { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] }] };
    const tl = buildTimeline({ chart: twice, lyrics, bpm: 120 })!;
    const s = buildChordSync(followContext(tl, lyrics), twice, lyrics);
    // The second Chorus (bars 6–7) lights the same tokens, at its own time.
    expect(s.lyric.filter((e) => e.key === '1:0:0').map((e) => e.tick)).toEqual([16, 24]);
  });

  it('between lines (a solo with no lyrics) no lyric chord is "now"', () => {
    const solo: SongChart = { ...chart, sections: [...chart.sections, { label: 'Solo', bars: [{ chords: ['Am'] }, { chords: ['G'] }] }] };
    const tl = buildTimeline({ chart: solo, lyrics, bpm: 120 })!;
    const s = buildChordSync(followContext(tl, lyrics), solo, lyrics);
    const head = startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: 0 });
    expect(chordFrame(s.lyric, s, playheadAt(tl, head, 13_000), { anticipation: 0 }).now).toBeNull();
    expect(chordFrame(s.chart, s, playheadAt(tl, head, 13_000), { anticipation: 0 }).now?.chord).toBe('Am');
  });
});

describe('meter changes', () => {
  it('ticks add up bar by bar across a 3/4 bar', () => {
    const odd: SongChart = { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['D', 'E'], time: '3/4' }, { chords: ['F'], time: '4/4' }] }] };
    const tl = buildTimeline({ chart: odd, bpm: 120 })!;
    const s = buildChordSync(followContext(tl, null), odd, null);
    expect(s.chart.map((e) => e.tick)).toEqual([0, 4, 6, 7]);
    expect(s.ticksAt).toEqual([0, 4, 7, 11]);
  });
});

describe('the Structure view of a song with no chart', () => {
  it('each lyric chord knows its box: the section\'s chords in order, a chord repeated right after itself one box', () => {
    const words = '# Verse\n[C]One [G]two\n[G]three [Am]four\n# Chorus\n[F]Five';
    const tl = buildTimeline({ lyrics: words, bpm: 120 })!;
    const s = buildChordSync(followContext(tl, words), null, words);
    expect(s.lyric.map((e) => [e.chord, e.box])).toEqual([
      ['C', '0:0'],
      ['G', '0:1'],
      ['G', '0:1'],
      ['Am', '0:2'],
      ['F', '1:0'],
    ]);
  });
});
