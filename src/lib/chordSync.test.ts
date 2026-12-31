import { describe, expect, it } from 'vitest';
import { meterOf } from './meter';
import { buildTimeline, playheadAt, startPlayhead } from './playhead';
import { followContext } from './followTempo';
import { barSlots, buildChordSync, chordFrame, lineChords, passingChords, simplifyChordSync, ANTICIPATION_BEATS, type ChordSync } from './chordSync';
import { barsAndGaps, chartSong, chordsOverWords, introRowTwice, roadMapWords, rowAboveEachLine, rowThenLines, rowWrittenOnce, type FixtureSong } from './__fixtures__/liveReadySongs';
import type { SongChart } from './ireal';
import { lyricsHash } from './lineTiming';
import { transposeChart, transposeLyrics } from './transpose';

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
  it('each chord gets a beat inside its line\'s time ("line:chord" keys): on a chart song, the chart\'s change', () => {
    const { sync } = setup();
    // Chart song (owner 12-16): each inline chord takes its chart change inside the line, not its
    // place in the words. Line 1 (bars 0–2): F on bar 2's F (tick 4). Line 2 (bars 2–4) starts on
    // the repeat bar's F: its G is the repeat's G (tick 10), its C bar 4's C (tick 12). The chorus'
    // last C is on beat 4 of "G / / C" (tick 23).
    expect(sync.lyric.map((e) => [e.chord, e.tick, e.key])).toEqual([
      ['C', 0, '0:0:0'],
      ['F', 4, '0:0:1'],
      ['G', 10, '0:1:0'],
      ['C', 12, '0:1:1'],
      ['F', 16, '1:0:0'],
      ['G', 20, '1:1:0'],
      ['C', 23, '1:1:1'],
    ]);
  });

  it('the chord token now and the next one, in the lit line', () => {
    const { sync, at } = setup();
    const f = chordFrame(sync.lyric, sync, at(2_600), { anticipation: 0.5 });
    expect(f.now?.key).toBe('0:0:1');
    expect(f.next?.key).toBe('0:1:0');
  });

  it('an exact "Sync lines" timing moves the chords with the lines', () => {
    // Line 2 starts on beat 7 (tick 6): line 1 is 6 beats long, its F on the chart's F (tick 4);
    // line 2's G on the chart's G, now inside line 2 (tick 6).
    const tl = buildTimeline({ chart, lyrics, bpm: 120, lineTiming: { v: 1, hash: lyricsHash(lyrics), at: [0, 6, 16, 20], mode: 'tap' } })!;
    expect(tl.timedLines).toBe(true);
    const s = buildChordSync(followContext(tl, lyrics), chart, lyrics);
    expect(s.lyric.slice(0, 3).map((e) => [e.chord, e.tick])).toEqual([
      ['C', 0],
      ['F', 4],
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

describe('inline chords on a chart song land on the chart\'s own change (owner 12-16, Mirage R3)', () => {
  // The words are not sung at a constant speed: by characters alone, G and F below would light a
  // bar late. On a chart song each inline chord takes the tick of the next chart change with the
  // same name inside its line; with no match it keeps its place in the words.
  const c: SongChart = {
    v: 1,
    source: 'ireal',
    title: 'Hudson Line',
    time: '4/4',
    sections: [{ label: 'Verse', bars: [{ chords: ['D-7'] }, { chords: ['G7'] }, { chords: ['C^7'] }, { chords: ['Bh7', 'E-^7'] }] }],
  };
  const words = '# Verse\n[Dm7]Walking all the way down Canal Street [G7]to [Cmaj7]the [Bm7b5]train [Emmaj7]now [Em]home';
  const s = () => {
    const tl = buildTimeline({ chart: c, lyrics: words, bpm: 120 })!;
    return buildChordSync(followContext(tl, words), c, words);
  };

  it('each inline chord takes its chart change (iReal names read as standard: -7 = m7, ^7 = maj7, h7 = m7b5, -^7 = mmaj7)', () => {
    const lyric = s().lyric;
    expect(lyric.slice(0, 4).map((e) => [e.chord, e.tick])).toEqual([
      ['Dm7', 0],
      ['G7', 4],
      ['Cmaj7', 8],
      ['Bm7b5', 12],
    ]);
    expect(lyric.find((e) => e.chord === 'Emmaj7')?.tick).toBe(14);
  });

  it('a chord written again right after itself is not a change: nothing after it is pushed out (Mirage R3 song 01)', () => {
    const row: SongChart = { ...c, sections: [{ label: 'Bridge', bars: [{ chords: ['F#-'] }, { chords: ['B7'] }, { chords: ['E'] }, { chords: ['E'] }, { chords: ['F#-'] }, { chords: ['B7'] }, { chords: ['E'] }] }] };
    const line = '# Bridge\n[F#m] [B7] [E] [E] [F#m] [B7] [E]';
    const tl = buildTimeline({ chart: row, lyrics: line, bpm: 120 })!;
    const sync = buildChordSync(followContext(tl, line), row, line);
    expect(sync.lyric.map((e) => [e.chord, e.tick])).toEqual([
      ['F#m', 0],
      ['B7', 4],
      ['E', 8],
      ['E', 12],
      ['F#m', 16],
      ['B7', 20],
      ['E', 24],
    ]);
  });

  // Codex audit 12-17 (03 #9): the held chord keeps its place in the words (an estimate); when
  // that fell after the chart's next change, it pushed the next chord out to it: G on beat 4
  // instead of beat 3, where the chart changes.
  it('a chord written again does not delay the change after it', () => {
    const bar: SongChart = { ...c, sections: [{ label: 'Verse', bars: [{ chords: ['C', 'G'] }] }] };
    const line = '# Verse\n[C]Hold it right [C]here [G]now';
    const tl = buildTimeline({ chart: bar, lyrics: line, bpm: 120 })!;
    const sync = buildChordSync(followContext(tl, line), bar, line);
    expect(sync.chart.map((e) => [e.chord, e.tick])).toEqual([
      ['C', 0],
      ['G', 2],
    ]);
    const g = sync.lyric.find((e) => e.chord === 'G')!;
    expect(g.tick).toBe(2);
    // The first C rings until G; the one written again never outlasts it.
    expect(sync.lyric[0]).toMatchObject({ chord: 'C', tick: 0 });
    expect(sync.lyric.filter((e) => e.chord === 'C').every((e) => e.end <= 2)).toBe(true);
  });

  it('a chord the chart does not have keeps its place in the words, after the one before', () => {
    const em = s().lyric[5];
    expect(em.chord).toBe('Em');
    expect(em.tick).toBeGreaterThanOrEqual(14);
    expect(em.tick).toBeLessThan(16);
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

// Live-ready songs (docs/plans/live-ready-songs.md §3): a chord row's chords loop under its sung lines, bar by bar.
describe('a chord row loops under the lines after it', () => {
  const syncOf = (song: FixtureSong, extra: { lineTiming?: unknown; durationSeconds?: number } = {}) => {
    const timeline = buildTimeline({ lyrics: song.lyrics, bpm: song.bpm, chart: song.chart, ...extra })!;
    const ctx = followContext(timeline, song.lyrics);
    return { timeline, ctx, sync: buildChordSync(ctx, song.chart, song.lyrics) };
  };
  const ev = (s: ChordSync) => s.lyric.map((e) => [e.chord, e.tick, e.end, e.key]);

  it('row then four lines: one chord a bar, looped for the whole section, keys on the row', () => {
    const { sync } = syncOf(rowThenLines);
    expect(ev(sync)).toEqual([
      ['Am', 0, 4, '0:0:0'],
      ['F', 4, 8, '0:0:1'],
      ['C', 8, 12, '0:0:2'],
      ['G', 12, 16, '0:0:3'],
      ['Am', 16, 20, '0:0:0'],
      ['F', 20, 24, '0:0:1'],
      ['C', 24, 28, '0:0:2'],
      ['G', 28, 32, '0:0:3'],
      ['F', 32, 36, '1:0:0'],
      ['G', 36, 40, '1:0:1'],
      ['Am', 40, 44, '1:0:2'],
      ['Am', 44, 48, '1:0:3'],
    ]);
    // The Structure view boxes: a chord repeated right after itself is one box.
    expect(sync.lyric.slice(8).map((e) => e.box)).toEqual(['1:0', '1:1', '1:2', '1:2']);
  });

  it('while singing, the chord to play lights in the row and the next one is outlined', () => {
    const { timeline, sync } = syncOf(rowThenLines);
    const head = startPlayhead({ from: 'x', songId: 'r', bpm: 120, startAt: 0 });
    // 9.8 s = bar 4, beat 4 of "Every horn…" (line 3): the loop's second Am → F next.
    const f = chordFrame(sync.lyric, sync, playheadAt(timeline, head, 9_800), { anticipation: 0.5 });
    expect(playheadAt(timeline, head, 9_800).line).toBe(3);
    expect(f.now).toMatchObject({ chord: 'Am', key: '0:0:0' });
    expect(f.change).toMatchObject({ chord: 'F', key: '0:0:1' });
    expect(f.anticipateChange).toBe(true);
  });

  it('bar lines split a bar between its chords on the counted beats', () => {
    const { sync } = syncOf(barsAndGaps);
    // "[E] [A] | [B] | [E]": bar 1 E (beats 1–2) A (3–4), bar 2 B, bar 3 E; twice.
    expect(sync.lyric.slice(0, 8).map((e) => [e.chord, e.tick])).toEqual([
      ['E', 0],
      ['A', 2],
      ['B', 4],
      ['E', 8],
      ['E', 12],
      ['A', 14],
      ['B', 16],
      ['E', 20],
    ]);
    // The wide gap: one chord a bar.
    expect(sync.lyric.slice(8).map((e) => [e.chord, e.tick])).toEqual([
      ['A', 24],
      ['E', 28],
      ['B', 32],
      ['B7', 36],
    ]);
  });

  it('an instrumental row with "x2" plays its loop twice; "to top" is not played', () => {
    const intro = syncOf(introRowTwice).sync.lyric.filter((e) => e.key?.startsWith('0:'));
    expect(intro.map((e) => [e.chord, e.tick])).toEqual([
      ['D', 0],
      ['A', 4],
      ['Bm', 8],
      ['G', 12],
      ['D', 16],
      ['A', 20],
      ['Bm', 24],
      ['G', 28],
    ]);
    const road = syncOf(roadMapWords).sync.lyric;
    // Outro "[C] [G] to top": once, then the song ends.
    expect(road.filter((e) => e.key?.startsWith('2:')).map((e) => [e.chord, e.tick, e.end])).toEqual([
      ['C', 32, 36],
      ['G', 36, 40],
    ]);
  });

  it('chords over words: each row lights over its own line', () => {
    const { sync } = syncOf(rowAboveEachLine);
    expect(sync.lyric.map((e) => [e.chord, e.tick, e.key])).toEqual([
      ['C', 0, '0:0:0'],
      ['G', 4, '0:0:1'],
      ['Am', 8, '0:2:0'],
      ['F', 12, '0:2:1'],
      ['C', 16, '0:4:0'],
      ['G', 20, '0:4:1'],
      ['F', 24, '0:6:0'],
      ['C', 28, '0:6:1'],
    ]);
  });

  it('a sung line with its own chords keeps them; the row loops under the others', () => {
    const words = '# Verse\n♪ [C] [G]\nPlain words here\n[Am]Own chords [F]here';
    const tl = buildTimeline({ lyrics: words, bpm: 120 })!;
    const s = buildChordSync(followContext(tl, words), null, words);
    expect(s.lyric.map((e) => [e.chord, e.tick, e.key])).toEqual([
      ['C', 0, '0:0:0'],
      ['G', 4, '0:0:1'],
      ['Am', 8, '0:2:0'],
      // F sits 11/15 into its words: 5.9 beats into the line → beat 7 (tick 14).
      ['F', 14, '0:2:1'],
    ]);
  });

  it('with "Sync lines", the loop starts on the row and runs to the next row', () => {
    // The row is tapped on bar 1, its first line a bar later: the loop starts on the row.
    const timing = { v: 1, hash: 'f0bd74e3', at: [0, 4, 8, 12, 16, 32, 32, 40], mode: 'tap' };
    const { sync } = syncOf(rowThenLines, { lineTiming: timing });
    const verse = sync.lyric.filter((e) => e.key?.startsWith('0:'));
    expect(verse[0]).toMatchObject({ chord: 'Am', tick: 0 });
    expect(verse[verse.length - 1].end).toBe(32);
    expect(sync.lyric.find((e) => e.key === '1:0:0')?.tick).toBe(32);
  });

  it('chart songs keep the chart\'s chords; inline chords over words are unchanged', () => {
    expect(syncOf(chartSong).sync.chart.map((e) => e.chord)).toEqual(['C', 'Am', 'F', 'G', 'F', 'G']);
    expect(syncOf(chordsOverWords).sync.lyric.map((e) => [e.chord, e.tick])).toEqual([
      ['G', 0],
      ['C', 5],
      ['G', 8],
      ['D', 13],
      ['C', 16],
      ['G', 20],
      ['D', 24],
      ['G', 29],
    ]);
  });

  it('a section written with no row plays the last progression of its kind (NOW / NEXT, nothing lit elsewhere)', () => {
    const { timeline, sync } = syncOf(rowWrittenOnce);
    expect(timeline.sections.map((s) => [s.label, s.start, s.length])).toEqual([
      ['Verse 1', 0, 4],
      ['Chorus', 4, 4],
      ['Verse 2', 8, 4],
    ]);
    // The row with "to chorus" after it is still a row.
    expect(sync.lyric.filter((e) => e.key?.startsWith('1:0:')).map((e) => e.chord)).toEqual(['C', 'D', 'G', 'G']);
    // Verse 2: Verse 1's chords, bar by bar, with no key (Verse 1's row is not lit while Verse 2 is sung).
    expect(sync.lyric.filter((e) => e.tick >= 32).map((e) => [e.chord, e.tick, e.key])).toEqual([
      ['G', 32, null],
      ['Em', 36, null],
      ['C', 40, null],
      ['D', 44, null],
    ]);
  });
});


// Live-ready songs, part 3 (docs/plans/live-ready-songs.md §5): a synced song's chord loops land on the tapped bars.
describe('a synced song: the row loops up to where the next section was tapped', () => {
  it('the verse row loops 16 bars (4 times), the chorus row starts on bar 16', () => {
    const lineTiming = { v: 1, hash: lyricsHash(rowThenLines.lyrics), at: [0, 0, 16, 32, 48, 64, 64, 72], mode: 'tap' };
    const tl = buildTimeline({ lyrics: rowThenLines.lyrics, bpm: 120, lineTiming })!;
    const sync = buildChordSync(followContext(tl, rowThenLines.lyrics), null, rowThenLines.lyrics);
    const verse = sync.lyric.filter((e) => e.key?.startsWith('0:0:'));
    const chorus = sync.lyric.filter((e) => e.key?.startsWith('1:0:'));
    // Am F C G, four times over 16 bars of 4 ticks.
    expect(verse.map((e) => e.tick)).toEqual(Array.from({ length: 16 }, (_, i) => i * 4));
    expect(verse[verse.length - 1].end).toBe(64);
    expect(chorus[0].tick).toBe(64);
  });
});

describe('simplified chords: passing chords (a beat or less) hidden, per musician (owner 12-16)', () => {
  const pc: SongChart = {
    v: 1,
    source: 'ireal',
    title: 'Bleecker Street',
    time: '4/4',
    sections: [{ label: 'Verse', bars: [{ chords: ['C', '/', '/', 'G7'] }, { chords: ['F'] }, { chords: ['A-', 'D7', 'G', '/'] }, { chords: ['C'] }] }],
  };
  const words = '# Verse\n[C]Walking down to Bleecker\n[Am]Hold on [G]tight';
  const built = () => {
    const tl = buildTimeline({ chart: pc, lyrics: words, bpm: 120 })!;
    return buildChordSync(followContext(tl, words), pc, words);
  };

  it('a chart chord that lasts a beat or less is passing; two beats or more is not', () => {
    const { chart } = passingChords(built());
    expect([...chart].sort()).toEqual(['0:0:3', '0:2:0', '0:2:1']);
  });

  it('a bar that changes at every beat keeps its first chord: the song is never left with none', () => {
    const fast: SongChart = { ...pc, sections: [{ label: 'Verse', bars: [{ chords: ['C', 'D-', 'E-', 'F'] }, { chords: ['G', 'F', 'E-', 'D-'] }] }] };
    const sync = buildChordSync(followContext(buildTimeline({ chart: fast, lyrics: '', bpm: 120 })!, ''), fast, '');
    expect([...passingChords(sync).chart].sort()).toEqual(['0:0:1', '0:0:2', '0:0:3', '0:1:1', '0:1:2', '0:1:3']);
    expect(simplifyChordSync(sync).chart.map((e) => e.chord)).toEqual(['C', 'G']);
  });

  it('a lyric chord is measured to the next chord, not to its line\'s end', () => {
    const sync: ChordSync = {
      chart: [],
      lyric: [
        { chord: 'C', tick: 0, end: 4, key: '0:0:0' },
        // Last chord of its line, one beat before the line ends, but rings on into the next line.
        { chord: 'G', tick: 3, end: 4, key: '0:0:1' },
        { chord: 'G', tick: 8, end: 9, key: '0:1:0' },
        { chord: 'D', tick: 9, end: 12, key: '0:1:1' },
      ],
      ticksAt: [0, 4, 8, 12],
      beatTicks: [1, 1, 1],
    };
    // G at 3 rings until G at 8 (5 beats); G at 8 lasts one beat (passing).
    expect([...passingChords(sync).lyric]).toEqual(['0:1:0']);
  });

  it('a token played again elsewhere for longer stays drawn (repeated sections)', () => {
    const sync: ChordSync = {
      chart: [],
      lyric: [
        { chord: 'E', tick: 0, end: 1, key: '0:0:0' },
        { chord: 'A', tick: 1, end: 4, key: '0:0:1' },
        { chord: 'E', tick: 4, end: 8, key: '0:0:0' },
      ],
      ticksAt: [0, 4, 8],
      beatTicks: [1, 1],
    };
    expect(passingChords(sync).lyric.size).toBe(0);
  });

  it('the simplified sync drops them: the chord before rings on, NOW and NEXT skip them', () => {
    const simple = simplifyChordSync(built());
    expect(simple.chart.map((e) => [e.chord, e.tick, e.end])).toEqual([
      ['C', 0, 4],
      ['F', 4, 10],
      ['G', 10, 12],
      ['C', 12, 16],
    ]);
    const tl = buildTimeline({ chart: pc, lyrics: words, bpm: 120 })!;
    const head = startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: 0 });
    // Beat 2 of bar 3 (tick 9): D7 in the full chart, still F simplified; G is next.
    const f = chordFrame(simple.chart, simple, playheadAt(tl, head, 4_600), { anticipation: 0 });
    expect(f.now?.chord).toBe('F');
    expect(f.next?.chord).toBe('G');
  });
});

// Mirage medley (12-22): a synced line often starts on a pickup, beat 4 of the bar before its
// section. It was cut at the end of the section it starts in: one beat for all its chords.
describe('a synced line sung across a section boundary', () => {
  const bars = (...names: string[]) => names.map((n) => ({ chords: n.split(' ') }));
  const song = (sections: SongChart['sections']): SongChart => ({ v: 1, source: 'ireal', title: 'Hudson Pickup', time: '4/4', sections });
  const built = (chart: SongChart | null, lyrics: string, at: number[] | null, extra: Partial<Parameters<typeof buildTimeline>[0]> = {}) => {
    const lineTiming = at ? { v: 1, hash: lyricsHash(lyrics), at, mode: 'tap' } : undefined;
    const timeline = buildTimeline({ chart, lyrics, bpm: 120, lineTiming, ...extra })!;
    expect(timeline.timedLines).toBe(!!at);
    return { timeline, sync: buildChordSync(followContext(timeline, lyrics), chart, lyrics) };
  };
  const ev = (s: ChordSync) => s.lyric.map((e) => [e.chord, e.tick, e.end]);

  const threeParts = song([
    { label: 'Intro', bars: bars('C', 'C', 'C', 'G') },
    { label: 'Verse', bars: bars('C', 'F', 'Am', 'G') },
    { label: 'Chorus', bars: bars('F', 'G', 'C', 'C') },
  ]);
  const pickups = '# Verse\n[G]The [C]last train [F]out of [Am]Hoboken [G]tonight\n# Chorus\n[G]And [F]I will [G]wait for [C]you';

  it('a line on the pickup runs until the next synced line: each chord on the chart\'s change', () => {
    // Beat 4 of bar 4 (tick 15) and of bar 8 (tick 31).
    const { sync } = built(threeParts, pickups, [15, 31]);
    expect(ev(sync)).toEqual([
      ['G', 15, 16],
      ['C', 16, 20],
      ['F', 20, 24],
      ['Am', 24, 28],
      ['G', 28, 31],
      ['G', 31, 32],
      ['F', 32, 36],
      ['G', 36, 40],
      ['C', 40, 48],
    ]);
  });

  it('while the pickup line is sung, the chord to play now is the chart\'s on every beat', () => {
    const { timeline, sync } = built(threeParts, pickups, [15, 31]);
    const head = startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: 0 });
    for (let beat = 15; beat < 48; beat++) {
      const pos = playheadAt(timeline, head, beat * 500 + 100);
      expect([beat, chordFrame(sync.lyric, sync, pos, { anticipation: 0 }).now?.chord]).toEqual([beat, chordFrame(sync.chart, sync, pos, { anticipation: 0 }).now?.chord]);
    }
  });

  it('a pickup before a solo with no words fills its own section, not the solo', () => {
    const withSolo = song([...threeParts.sections, { label: 'Solo', bars: bars('Dm', 'Dm', 'Dm', 'Dm') }]);
    const { sync } = built(withSolo, pickups, [15, 31]);
    expect(sync.lyric[sync.lyric.length - 1]).toMatchObject({ chord: 'C', tick: 40, end: 48 });
  });

  it('the last words of a section, short and in its last bar, do not ring through the solo after it', () => {
    const c = song([{ label: 'Verse', bars: bars('C', 'F', 'G', 'C') }, { label: 'Solo', bars: bars('Dm', 'C', 'Dm', 'C') }]);
    const { sync } = built(c, '# Verse\n[C]Down on [F]Canal [G]Street\n[C]Tonight', [0, 13]);
    expect(sync.lyric[sync.lyric.length - 1]).toMatchObject({ chord: 'C', tick: 13, end: 16 });
  });

  // Review of #778: only a real pickup crosses into the next section.
  it('a last line that is not a pickup ends with its section, also when the next line comes late', () => {
    const c = song([{ label: 'Verse', bars: bars('C', 'F', 'G', 'C') }, { label: 'Chorus', bars: bars('Am', 'Em', 'G', 'C') }]);
    const { sync } = built(c, '# Verse\n[C]Down\n[G]Walking [E]home [Em]alone\n# Chorus\n[G]Hold on', [0, 8, 24]);
    expect(ev(sync)).toEqual([
      ['C', 0, 8],
      ['G', 8, 12],
      ['E', 12, 14],
      ['Em', 14, 16],
      ['G', 24, 32],
    ]);
  });

  it('a section\'s only line, late in its last bar, does not ring through the solo after it', () => {
    const c = song([{ label: 'Verse', bars: bars('C', 'F', 'G', 'C') }, { label: 'Solo', bars: bars('Am', 'Em', 'Am', 'Em') }]);
    const { sync } = built(c, '# Verse\n[C]Good[G]night [Em]now', [13]);
    expect(sync.lyric[sync.lyric.length - 1]).toMatchObject({ chord: 'Em', tick: 15, end: 16 });
    // The same before a section with words of its own.
    const d = song([{ label: 'Verse', bars: bars('C', 'F', 'G', 'C') }, { label: 'Chorus', bars: bars('Am', 'Em', 'Am', 'Em') }]);
    const verse = built(d, '# Verse\n[C]Good[G]night [Em]now\n# Chorus\n[Am]Hold on', [13, 24]).sync.lyric.filter((e) => e.key?.startsWith('0:'));
    expect(verse.every((e) => e.end <= 16)).toBe(true);
  });

  it('one short line in a section, then instrumental bars: it ends with its section', () => {
    const c = song([{ label: 'Verse', bars: bars('C', 'F', 'G', 'C') }, { label: 'Solo', bars: bars('C', '/', '/', '/') }, { label: 'Chorus', bars: bars('F', 'G') }]);
    const end = (at: number) => built(c, '# Verse\n[C]Tonight\n# Chorus\n[F]Hold on', [at, 32]).sync.lyric[0].end;
    expect([4, 12, 13, 15].map(end)).toEqual([16, 16, 16, 16]);
  });

  it('a pickup a whole bar early, or of two lines, runs on too', () => {
    const whole = built(threeParts, '# Verse\n[G]The [C]last train [F]out of [Am]Hoboken [G]tonight', [12]).sync;
    expect(ev(whole)).toEqual([
      ['G', 12, 16],
      ['C', 16, 20],
      ['F', 20, 24],
      ['Am', 24, 28],
      ['G', 28, 32],
    ]);
    const two = built(threeParts, '# Verse\n[G]Oh the\n[G]Last [C]train [F]out of [Am]Hoboken [G]tonight', [13, 15]).sync;
    expect(ev(two)).toEqual([
      ['G', 13, 15],
      ['G', 15, 16],
      ['C', 16, 20],
      ['F', 20, 24],
      ['Am', 24, 28],
      ['G', 28, 32],
    ]);
  });

  it('names that do not tell: a pickup when the section\'s next line is sung in the section after', () => {
    const c = song([{ label: 'Part one', bars: bars('C', 'C', 'C', 'G') }, { label: 'Part two', bars: bars('C', 'F', 'G', 'C') }]);
    const last = (lyrics: string, at: number[]) => built(c, lyrics, at).sync.lyric.filter((e) => e.key?.startsWith('0:0:')).map((e) => [e.chord, e.tick, e.end]);
    // No names at all, the song's first line: its next line is in the section after.
    expect(last('[G]Down [C]on [F]Canal\n[G]Hold on', [15, 24])).toEqual([
      ['G', 15, 16],
      ['C', 16, 20],
      ['F', 20, 24],
    ]);
    // Its only line, another section's words after it: it ends with its section.
    expect(last('# Hook\n[G]Good[C]night\n# Tail\n[G]Hold on', [13, 24]).every(([, , end]) => Number(end) <= 16)).toBe(true);
    // Its only line, nothing after it.
    expect(last('[G]Good[C]night', [13]).every(([, , end]) => Number(end) <= 16)).toBe(true);
  });

  it('a pickup into a section in another meter', () => {
    const c = song([
      { label: 'Intro', bars: bars('C', 'G') },
      { label: 'Verse', bars: [{ chords: ['C'], time: '3/4' }, { chords: ['F'] }, { chords: ['G'] }] },
    ]);
    // 4/4, 4/4, then 3/4: bars at 0, 4, 8, 11, 14. The pickup is on beat 4 of bar 2 (tick 7).
    const { timeline, sync } = built(c, '# Verse\n[G]The [C]last train [F]out of [G]Hoboken', [7]);
    expect(timeline.bars.map((b) => b.meter.num)).toEqual([4, 4, 3, 3, 3]);
    expect(ev(sync)).toEqual([
      ['G', 7, 8],
      ['C', 8, 11],
      ['F', 11, 14],
      ['G', 14, 17],
    ]);
  });

  it('a track\'s tempo map changes the clock, not the beats the chords are on', () => {
    const tempoMap = { firstDownbeatMs: 0, segments: [{ at: 0, bpm: 120 }, { at: 8_000, bpm: 96 }] };
    const { timeline, sync } = built(threeParts, pickups, [15, 31], { tempoMap });
    expect(timeline.bars.some((b) => b.tempo != null)).toBe(true);
    expect(sync.lyric).toEqual(built(threeParts, pickups, [15, 31]).sync.lyric);
  });

  it('where the chart changes to a chord the pickup line does not write, its chord goes off', () => {
    // The chorus goes F G C C: the line writes only G and F.
    const { sync } = built(threeParts, '# Verse\n[C]Down on Canal\n# Chorus\n[G]And [F]I will wait', [16, 31]);
    expect(ev(sync).slice(-2)).toEqual([
      ['G', 31, 32],
      ['F', 32, 36],
    ]);
  });

  it('a chord of the pickup line that would light on another chord of the chart stays off', () => {
    // No Bm on the chart: its place in the words is not where the band plays it.
    const { sync } = built(threeParts, '# Verse\n[C]Down on Canal\n# Chorus\n[G]And [F]I will wait [Bm]for you', [16, 31]);
    expect(sync.lyric.map((e) => e.chord)).not.toContain('Bm');
  });

  it('in the bar before the section too, a chord of the pickup lights only where the chart plays it', () => {
    // No Bm on the chart; F is written on the pickup, and the chart comes to it on bar 2 of the verse.
    const at = (line: string) => ev(built(threeParts, `# Verse\n${line}`, [13]).sync);
    expect(at('[Bm]Oh the [C]last train')).toEqual([['C', 16, 20]]);
    expect(at('[F]Oh the last train')).toEqual([['F', 20, 24]]);
  });

  it('NEXT never counts down to a chord with no time of its own', () => {
    // The words are headed as the section that ends, so they stay in its last beat: G and C both land on it.
    const c = song([{ label: 'Chorus', bars: bars('C', 'C', 'C', 'G') }, { label: 'Chorus 2', bars: bars('C', 'F', 'Am', 'G') }]);
    const { timeline, sync } = built(c, '# Chorus\n[G]The [C]last train\n[Am]Hold on', [15, 24]);
    expect(sync.lyric.filter((e) => e.end <= e.tick)).toEqual([]);
    const head = startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: 0 });
    // Beat 8: the next chord is the one that lights on beat 15.
    const next = chordFrame(sync.lyric, sync, playheadAt(timeline, head, 8 * 500), { anticipation: 0 }).next;
    expect(next).toMatchObject({ chord: 'C', beatsLeft: 7 });
    expect(chordFrame(sync.lyric, sync, playheadAt(timeline, head, 15 * 500 + 100), { anticipation: 0 }).now?.chord).toBe('C');
  });

  it('with no chart too: a synced pickup line keeps its whole length', () => {
    const words = '# Verse\n[C]Down on Canal\n# Chorus\n[G]Hold [C]on\n[F]Hold on';
    // The chorus starts on bar 5 (tick 16), its first line a beat before; the next one on bar 7.
    const { sync } = built(null, words, [0, 15, 24]);
    const on = sync.lyric.filter((e) => e.key?.startsWith('1:0'));
    expect(on.map((e) => e.chord)).toEqual(['G', 'C']);
    expect(on[0].tick).toBe(15);
    expect(on[1].tick).toBeGreaterThan(16);
    expect(on[1].end).toBe(24);
  });

  describe('a chord held from before the line, that comes back later in it', () => {
    const held = song([{ label: 'Verse', bars: bars('G', '/', 'B', 'G') }, { label: 'Chorus', bars: bars('C', 'C', 'C', 'C') }]);
    const words = '# Verse\n[G]Ooh\n[G]Walking down [B]Bleecker [G]alone';

    it('G, B, G on a held G: the first G stays at the line\'s start', () => {
      const { sync } = built(held, words, [0, 3]);
      expect(ev(sync)).toEqual([
        ['G', 0, 3],
        ['G', 3, 8],
        ['B', 8, 12],
        ['G', 12, 16],
      ]);
    });

    it('also when the line is a pickup and the chart writes the held chord again on the downbeat', () => {
      const c = song([{ label: 'Intro', bars: bars('C', 'C', 'C', 'G') }, { label: 'Verse', bars: bars('G', 'B', 'G', 'C') }]);
      const { sync } = built(c, '# Verse\n[G]Walking [B]down [G]Bleecker [C]alone', [15]);
      expect(ev(sync)).toEqual([
        ['G', 15, 20],
        ['B', 20, 24],
        ['G', 24, 28],
        ['C', 28, 32],
      ]);
    });

    it('a line that skips chords of the chart: its chord goes off where the chart changes', () => {
      // The chart goes round twice (Gm F Eb Cm); the line leaves out F and Cm the second time.
      const c = song([{ label: 'Chorus', bars: bars('G- F', 'Eb C-', 'G- F', 'Eb C-', 'G- F') }]);
      const { sync } = built(c, '# Chorus\n[Gm]Ooh\n[Gm]Hold [F]on [Eb]to [Cm]me [Gm]all [Eb]night [Gm]long', [0, 1]);
      expect(ev(sync)).toEqual([
        ['Gm', 0, 1],
        ['Gm', 1, 2],
        ['F', 2, 4],
        ['Eb', 4, 6],
        ['Cm', 6, 8],
        ['Gm', 8, 10],
        ['Eb', 12, 14],
        ['Gm', 16, 18],
      ]);
    });

    it('goes off while the chart plays another chord, and lights again when the chart comes back to it', () => {
      const on = (...names: string[]) => ev(built(song([{ label: 'Intro', bars: bars('D') }, { label: 'Verse', bars: bars(...names) }]), `# Verse\n[${names[0]}]Down on Canal`, [6]).sync).map(([, a, z]) => [a, z]);
      expect(on('G', 'Gsus4 G', 'G', 'G')).toEqual([
        [6, 8],
        [10, 20],
      ]);
      expect(on('G', 'G', 'C', 'G', 'G', 'G')).toEqual([
        [6, 12],
        [16, 28],
      ]);
      expect(on('C', 'C/E', 'C', 'C')).toEqual([
        [6, 8],
        [12, 20],
      ]);
    });

    it('comes back only until the next chord the line writes', () => {
      const c = song([{ label: 'Verse', bars: bars('G', 'C', 'G', 'D', 'G') }]);
      const { sync } = built(c, '# Verse\n[G]Down on [D]Canal', [2]);
      expect(ev(sync)).toEqual([
        ['G', 2, 4],
        ['G', 8, 12],
        ['D', 12, 16],
      ]);
      // One chord drawn once: both times it is the same token.
      expect(sync.lyric.map((e) => e.key)).toEqual(['0:0:0', '0:0:0', '0:0:1']);
    });

    it('a chord written twice while the chart leaves it and comes back: the second one is the return', () => {
      const c = song([{ label: 'Verse', bars: bars('C', 'G', 'C', 'D-', 'C') }]);
      const { sync } = built(c, '# Verse\n[C]Ooh\n[C]Down on [C]Canal [Dm]Street', [0, 1]);
      expect(ev(sync)).toEqual([
        ['C', 0, 1],
        ['C', 1, 4],
        ['C', 8, 12],
        ['Dm', 12, 16],
      ]);
    });

    it('A# in the words is the chart\'s Bb: ringing, coming back, and where it goes off', () => {
      const c = song([{ label: 'Verse', bars: bars('Bb', '/', 'Eb', 'Bb') }]);
      const { sync } = built(c, '# Verse\n[A#]Ooh\n[A#]Walking down [D#]Bleecker [A#]alone', [0, 3]);
      expect(ev(sync)).toEqual([
        ['A#', 0, 3],
        ['A#', 3, 8],
        ['D#', 8, 12],
        ['A#', 12, 16],
      ]);
    });

    it('a transposed song lights the same beats, sharps in the words and flats on the chart', () => {
      const ticks = (s: ChordSync) => s.lyric.map((e) => [e.tick, e.end, e.key]);
      for (const [c, w, at] of [[held, words, [0, 3]], [{ ...threeParts, key: 'C' }, pickups, [15, 31]]] as const) {
        const as = ticks(built(c, w, [...at]).sync);
        for (let n = 1; n < 12; n++) {
          for (const flats of [true, false]) expect(ticks(built(transposeChart(c, n), transposeLyrics(w, n, flats), [...at]).sync)).toEqual(as);
        }
      }
    });

    it('a first chord written later in the words still takes its change', () => {
      const { sync } = built(held, '# Verse\n[G]Ooh\nWalking down Bleecker [G]alone', [0, 3]);
      expect(sync.lyric[sync.lyric.length - 1]).toMatchObject({ chord: 'G', tick: 12 });
    });
  });

  describe('as before', () => {
    it('lines with no timing of their own end with their section', () => {
      const { sync } = built(threeParts, '# Verse\n[C]The last train [F]out of [Am]Hoboken [G]tonight\n# Chorus\n[F]I will [G]wait for [C]you', null);
      expect(ev(sync)).toEqual([
        ['C', 16, 20],
        ['F', 20, 24],
        ['Am', 24, 28],
        ['G', 28, 32],
        ['F', 32, 36],
        ['G', 36, 40],
        ['C', 40, 48],
      ]);
    });

    it('a line with no timing of its own that starts on a held chord: its chords take the chart\'s changes', () => {
      // Two lines share the four bars: the second one's start (bar 3) is an estimate.
      const c = song([{ label: 'Verse', bars: bars('C', 'G', '/', 'B G') }]);
      const { sync } = built(c, '# Verse\n[C]Down on Canal\n[G]Walking down Bleecker', null);
      expect(ev(sync)).toEqual([
        ['C', 0, 8],
        ['G', 14, 16],
      ]);
    });

    it('a section played again with no lines of its own: its last line ends with it', () => {
      const twice = song([{ label: 'Chorus', bars: bars('F', 'G') }, { label: 'Chorus', bars: bars('F', 'G') }, { label: 'Verse', bars: bars('C', 'C') }]);
      const { sync } = built(twice, '# Chorus\n[F]Hold on [G]tight\n# Verse\n[C]Down on Canal', [0, 16]);
      expect(ev(sync)).toEqual([
        ['F', 0, 4],
        ['G', 4, 8],
        ['C', 16, 24],
      ]);
    });

    it('"Chorus x2" with a late first line: the first time through ends with its section', () => {
      const { sync } = built(null, '# Chorus x2\n[F]Hold on\n[G]Hold on tight\n# Verse\n[C]Down', [1, 8, 32]);
      expect(sync.lyric.filter((e) => e.chord === 'G').map((e) => [e.tick, e.end])).toEqual([
        [8, 16],
        [24, 32],
      ]);
    });

    it('an arrangement: the pickup runs on only into the section it leads to', () => {
      const order = (...at: number[]) => ({ arrangement: { v: 1, order: at.map((k) => ({ at: k, label: threeParts.sections[k].label })) } });
      const on = (at: number[]) => built(threeParts, pickups, [15, 31], order(...at)).sync.lyric.filter((e) => e.key?.startsWith('1:0'));
      // Verse, Chorus, Verse: the chorus line has its section after it, then (last Verse) nothing.
      expect(on([1, 2, 1]).map((e) => [e.chord, e.tick]).slice(0, 4)).toEqual([
        ['G', 15],
        ['F', 16],
        ['G', 20],
        ['C', 24],
      ]);
      // Verse, Intro: the chorus is not played; its pickup stays in the verse's last beat.
      expect(on([1, 0]).every((e) => e.end <= 16)).toBe(true);
    });

    it('a one-bar section before a solo keeps its line', () => {
      const c = song([{ label: 'Tag', bars: bars('C') }, { label: 'Solo', bars: bars('Dm', 'C') }]);
      const { sync } = built(c, '# Tag\n[C]Hey', [0]);
      expect(ev(sync)).toEqual([['C', 0, 4]]);
    });

    it('a row of chords ends with its section', () => {
      const c = song([{ label: 'Intro', bars: bars('C', 'G') }, { label: 'Verse', bars: bars('Am', 'F', 'C', 'G') }]);
      const { sync } = built(c, '# Intro\n[C] [G]\n# Verse\n[F]Down on [C]Canal [G]Street', [0, 12]);
      expect(ev(sync)[1]).toEqual(['G', 4, 8]);
    });
  });
});
