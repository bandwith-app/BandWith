import { describe, expect, it } from 'vitest';
import type { SongChart } from './ireal';
import { barMs, beatOfTick, meterOf, normalizeTime, parseGrouping, songMeter, tickBpm, tickMs } from './meter';
import { liveLines, lyricsHash, timingFromBars, validLineTiming } from './lineTiming';
import {
  buildTimeline,
  canFollow,
  continuePlayhead,
  holdSection,
  parsePlayheadState,
  playheadAt,
  realign,
  releaseHold,
  setPlayheadSpeed,
  startPlayhead,
  stopPlayhead,
  tickToBar,
  type Timeline,
} from './playhead';
import { barsAndGaps, chartSong, chordsOverWords, introRowTwice, roadMapWords, rowAboveEachLine, rowThenLines, type FixtureSong } from './__fixtures__/liveReadySongs';

const chart = (sections: [string, { chords: string[]; fermata?: boolean; time?: string; text?: string }[]][], time = '4/4'): SongChart => ({
  v: 1,
  source: 'ireal',
  title: 'Brooklyn Bridge Blues',
  time,
  sections: sections.map(([label, bars]) => ({ label, bars })),
});
const bars = (...c: string[]) => c.map((x) => ({ chords: [x] }));

describe('meter', () => {
  it('counts simple meters beat by beat', () => {
    expect(meterOf('4/4').beats).toEqual([1, 1, 1, 1]);
    expect(meterOf('3/4').beats).toEqual([1, 1, 1]);
    expect(meterOf('2/4').beats).toEqual([1, 1]);
    expect(meterOf('5/4').beats).toEqual([1, 1, 1, 1, 1]);
  });

  it('counts 6/8 and 12/8 in dotted beats of three eighths', () => {
    expect(meterOf('6/8')).toMatchObject({ beats: [3, 3], compound: true, starts: [0, 3] });
    expect(meterOf('12/8')).toMatchObject({ beats: [3, 3, 3, 3], compound: true });
    // BPM is the dotted beat: 6/8 at 60 = one second a dotted beat, two a bar.
    expect(barMs(meterOf('6/8'), 60)).toBeCloseTo(2000);
    expect(tickBpm(meterOf('6/8'), 60)).toBeCloseTo(180);
  });

  it('groups odd meters: the chart’s own grouping, else twos and a three', () => {
    expect(meterOf('7/8').beats).toEqual([2, 2, 3]);
    expect(meterOf('5/8').beats).toEqual([2, 3]);
    expect(meterOf('7/8', [3, 2, 2]).beats).toEqual([3, 2, 2]);
    expect(meterOf('7/8', [3, 3]).beats).toEqual([2, 2, 3]); // doesn't add up: ignored
    // BPM is the quarter: a 7/8 at 120 is 3.5 quarters.
    expect(barMs(meterOf('7/8'), 120)).toBeCloseTo(1750);
    expect(tickMs(meterOf('7/8'), 120)).toBeCloseTo(250);
  });

  it('reads the grouping written on the chart', () => {
    expect(parseGrouping('2+2+3', 7)).toEqual([2, 2, 3]);
    expect(parseGrouping('Solo (3 + 2 + 2)', 7)).toEqual([3, 2, 2]);
    expect(parseGrouping('2+2', 7)).toBeNull();
    const c = chart([['A', [{ chords: ['C'], text: '3+2+2' }]]], '7/8');
    expect(songMeter({ chart: c }).beats).toEqual([3, 2, 2]);
  });

  it("prefers the song's time signature, then the chart's, then 4/4", () => {
    expect(songMeter({ timeSignature: '3/4', chart: chart([['A', bars('C')]], '4/4') }).time).toBe('3/4');
    expect(songMeter({ chart: chart([['A', bars('C')]], '6/8') }).time).toBe('6/8');
    expect(songMeter({}).time).toBe('4/4');
    expect(normalizeTime(' 12 / 8 ')).toBe('12/8');
    expect(normalizeTime('4/3')).toBeNull();
    expect(normalizeTime('waltz')).toBeNull();
  });

  it("6/8 or 7/8 only from the chart (iReal, or no meter picked): the BPM counts every eighth, as before live mode", () => {
    const fromChart = songMeter({ chart: chart([['A', bars('C')]], '6/8') });
    expect(fromChart.perTick).toBe(true);
    expect(tickMs(fromChart, 120)).toBeCloseTo(500);
    expect(barMs(fromChart, 120)).toBeCloseTo(3000);
    expect(barMs(songMeter({ chart: chart([['A', bars('C')]], '7/8') }), 120)).toBeCloseTo(3500);
    // The admin picked 6/8 (even the chart's own): the BPM is the dotted beat.
    const picked = songMeter({ timeSignature: '6/8', chart: chart([['A', bars('C')]], '6/8') });
    expect(picked.perTick).toBeFalsy();
    expect(barMs(picked, 120)).toBeCloseTo(1000);
    // x/4 is the same either way.
    expect(barMs(songMeter({ chart: chart([['A', bars('C')]], '3/4') }), 120)).toBeCloseTo(1500);
  });

  it('a time change inside a chart-only song keeps the same BPM rule', () => {
    const c = chart([['A', [{ chords: ['C'] }, { chords: ['F'], time: '6/8' }]]], '4/4');
    const t = buildTimeline({ bpm: 120, chart: c });
    expect(t!.bars[1].meter.perTick).toBe(true);
    const picked = buildTimeline({ bpm: 120, timeSignature: '4/4', chart: c });
    expect(picked!.bars[1].meter.perTick).toBeFalsy();
  });

  it('finds the counted beat of a tick', () => {
    const m = meterOf('7/8');
    expect([0, 1, 2, 3, 4, 5, 6].map((t) => beatOfTick(m, t).beat)).toEqual([0, 0, 1, 1, 2, 2, 2]);
    expect(beatOfTick(m, 4).first).toBe(true);
    expect(beatOfTick(m, 5).first).toBe(false);
  });
});

describe('line timing', () => {
  it('keeps a line sung in the pickup (before bar 1), down to a bar of ticks early; refuses further', async () => {
    const { asLineTiming, MIN_LINE_TICK } = await import('./lineTiming');
    const lyrics = '# Verse\nOh\nOne\nTwo';
    const t = { ...timingFromBars(lyrics, [1, 1, 1], 4), at: [-1, 0, 4] };
    expect(asLineTiming(t)?.at).toEqual([-1, 0, 4]);
    expect(validLineTiming(t, lyrics)).not.toBeNull();
    expect(asLineTiming({ ...t, at: [MIN_LINE_TICK - 1, 0, 4] })).toBeNull();
    const c = chart([['Verse', bars('C', 'F')]]);
    const tl = buildTimeline({ chart: c, lyrics, lineTiming: t })!;
    expect(tl.lines[0]).toBeLessThan(0);
    const T = 1_000_000;
    const head = startPlayhead({ from: 'l', songId: 's', bpm: 120, startAt: T });
    expect(playheadAt(tl, head, T + 100).line).toBe(1);
  });

  const lyrics = '# Verse\n[C]Crossing the [F]bridge at night\nLights on the river\n\n# Chorus\n{bv}(ooh){/bv} Brooklyn [G]calls';

  it('lists the lines with words only (no chords, no voice markers)', () => {
    expect(liveLines(lyrics)).toEqual([
      { section: 0, line: 0, text: 'Crossing the bridge at night' },
      { section: 0, line: 1, text: 'Lights on the river' },
      { section: 1, line: 0, text: '(ooh) Brooklyn calls' },
    ]);
  });

  it('keeps the timing when only chords change, drops it when the words change', () => {
    const t = timingFromBars(lyrics, [2, 2, 4], 4);
    expect(t.at).toEqual([0, 8, 16]);
    expect(validLineTiming(t, lyrics)).not.toBeNull();
    expect(validLineTiming(t, lyrics.replace('[F]', '[Am]'))).not.toBeNull();
    expect(validLineTiming(t, lyrics.replace('Lights', 'Lamps'))).toBeNull();
    expect(validLineTiming(t, lyrics + '\nOne more line')).toBeNull();
    expect(validLineTiming({ v: 2 }, lyrics)).toBeNull();
    expect(lyricsHash(lyrics)).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('timeline', () => {
  it('plays out the chart, with sections and the lyric lines on the matching sections', () => {
    const c = chart([['Verse', bars('C', 'F', 'G', 'C')], ['Chorus', bars('F', 'G')]]);
    const tl = buildTimeline({ chart: c, lyrics: '# Verse\nOne\nTwo\n# Chorus\nThree' })!;
    expect(tl.source).toBe('chart');
    expect(tl.bars).toHaveLength(6);
    expect(tl.sections.map((s) => [s.label, s.start, s.length])).toEqual([
      ['Verse', 0, 4],
      ['Chorus', 4, 2],
    ]);
    expect(tl.lines).toEqual([0, 2, 4]);
    expect(tl.timedLines).toBe(false);
  });

  it('uses the stored line timing (in ticks) when it matches the lyrics', () => {
    const lyrics = '# Verse\nOne\nTwo\nThree';
    const c = chart([['Verse', bars('C', 'F', 'G', 'C')]]);
    const tl = buildTimeline({ chart: c, lyrics, lineTiming: timingFromBars(lyrics, [1, 1, 2], 4) })!;
    expect(tl.lines).toEqual([0, 1, 2]);
    expect(tl.timedLines).toBe(true);
    expect(tickToBar(tl.bars, 6)).toBe(1.5);
  });

  it('with no chart: lyric sections, two bars a line, "x2" twice, stretched to the song length', () => {
    const tl = buildTimeline({ lyrics: '# Verse\nA\nB\n# Chorus x2\nC' })!;
    expect(tl.source).toBe('lyrics');
    expect(tl.sections.map((s) => [s.label, s.length])).toEqual([
      ['Verse', 4],
      ['Chorus x2', 2],
      ['Chorus x2', 2],
    ]);
    // 4/4 at 120 = 2 s a bar; 32 s → 16 bars instead of 8.
    const long = buildTimeline({ lyrics: '# Verse\nA\nB\n# Chorus x2\nC', bpm: 120, durationSeconds: 32 })!;
    expect(long.bars).toHaveLength(16);
    expect(buildTimeline({})).toBeNull();
  });

  it('a two-line "Chorus x2": the second pass has the lines too, and the playhead shows them', () => {
    const tl = buildTimeline({ lyrics: '# Verse\nA\nB\n# Chorus x2\nC\nD' })!;
    // Verse 0–4, Chorus 4–8, Chorus again 8–12: two bars a line.
    expect(tl.lines).toEqual([0, 2, 4, 6]);
    expect(tl.cues).toEqual([
      { at: 0, line: 0 },
      { at: 2, line: 1 },
      { at: 4, line: 2 },
      { at: 6, line: 3 },
      { at: 8, line: 2 },
      { at: 10, line: 3 },
    ]);
    const T = 1_000_000;
    const head = startPlayhead({ from: 'l', songId: 's', bpm: 120, startAt: T });
    // 4/4 at 120: 2 s a bar. Bar 9 = the second chorus' first line.
    expect(playheadAt(tl, head, T + 9 * 2000).line).toBe(2);
    expect(playheadAt(tl, head, T + 11 * 2000).line).toBe(3);
  });

  // Owner 12-16: the line lit with the music felt late. It lights a touch before its downbeat:
  // about 300 ms, never more than one beat. Display only: the cues (and Sync lines' timings) stay put.
  it('lights a line a touch before its downbeat (≈300 ms, at most a beat); bar, beat and cues stay put', () => {
    const tl = buildTimeline({ lyrics: '# Verse\nA\nB\n# Chorus x2\nC\nD' })!;
    const T = 1_000_000;
    const head = startPlayhead({ from: 'l', songId: 's', bpm: 120, startAt: T });
    // Line B starts on bar 2 = 4 s in (2 s a bar, 500 ms a beat).
    expect(playheadAt(tl, head, T + 3_650).line).toBe(0);
    expect(playheadAt(tl, head, T + 3_750)).toMatchObject({ line: 1, bar: 1, beat: 3 });
    expect(tl.cues[1]).toEqual({ at: 2, line: 1 });
    // At 240 BPM a beat is 250 ms: the lead is one beat, not 300 ms.
    const fast = startPlayhead({ from: 'l', songId: 's', bpm: 240, startAt: T });
    expect(playheadAt(tl, fast, T + 2_000 - 260).line).toBe(0);
    expect(playheadAt(tl, fast, T + 2_000 - 240).line).toBe(1);
  });

  // Codex audit 12-17 (03 #10): the lead looked past a fermata. A one-bar verse ending on a
  // fermata at 120 BPM: at 1.8 s the chorus line lit, at 2 s (waiting for the leader's tap) the
  // verse line came back. The next downbeat is the tap, not the clock: no lead across a fermata.
  it('never lights the line after a fermata before the leader continues', () => {
    const c = chart([
      ['Verse', [{ chords: ['C'], fermata: true }]],
      ['Chorus', bars('F', 'G')],
    ]);
    const tl = buildTimeline({ chart: c, lyrics: '# Verse\nHold it right here\n# Chorus\nNow we go' })!;
    const T = 1_000_000;
    const head = startPlayhead({ from: 'l', songId: 's', bpm: 120, startAt: T });
    expect(tl.cues.map((q) => [q.at, q.line])).toEqual([
      [0, 0],
      [1, 1],
    ]);
    for (const ms of [1_000, 1_750, 1_800, 1_990, 2_000, 2_500, 30_000]) expect([ms, playheadAt(tl, head, T + ms).line]).toEqual([ms, 0]);
    expect(playheadAt(tl, head, T + 2_500).waiting).toBe(true);
    // The tap: the chorus, now.
    const next = continuePlayhead(head, T + 2_500, tl);
    expect(playheadAt(tl, next, T + 2_600)).toMatchObject({ bar: 1, line: 1, waiting: false });
  });

  it('with a chart: a lyric "Chorus x2" goes on the next two choruses of the chart', () => {
    const c = chart([['Verse', bars('C', 'F')], ['Chorus', bars('F', 'G')], ['Chorus', bars('F', 'G')]]);
    const tl = buildTimeline({ chart: c, lyrics: '# Verse\nOne\n# Chorus x2\nTwo\nThree' })!;
    expect(tl.cues.map((q) => [q.at, q.line])).toEqual([
      [0, 0],
      [2, 1],
      [3, 2],
      [4, 1],
      [5, 2],
    ]);
  });

  it('can follow a song with a BPM and a chart or lyrics', () => {
    expect(canFollow({ bpm: 96, lyrics: 'One line' })).toBe(true);
    expect(canFollow({ bpm: null, lyrics: 'One line' })).toBe(false);
    expect(canFollow({ bpm: 96 })).toBe(false);
  });
});

describe('playhead', () => {
  // 4/4 at 120: 2 s a bar. A (4 bars) B (2 bars, the last with a fermata) C (2 bars).
  const c = chart([
    ['A', bars('C', 'F', 'G', 'C')],
    ['B', [{ chords: ['Am'] }, { chords: ['G'], fermata: true }]],
    ['C', bars('F', 'C')],
  ]);
  const tl = buildTimeline({ chart: c })!;
  const T = 1_000_000;
  const start = startPlayhead({ from: 'leader', songId: 's1', bpm: 120, startAt: T });

  it('derives bar, beat, section and the next section from the start time', () => {
    expect(playheadAt(tl, start, T - 500)).toMatchObject({ before: true, bar: 0 });
    expect(playheadAt(tl, start, T + 500)).toMatchObject({ bar: 0, beat: 1, section: 0, next: 1, barsToNext: 4 });
    expect(playheadAt(tl, start, T + 6_100)).toMatchObject({ bar: 3, beat: 0, barsToNext: 1 });
    expect(playheadAt(tl, start, T + 8_000)).toMatchObject({ bar: 4, section: 1 });
  });

  it('applies the clock offset like the click (their clock minus mine)', () => {
    // My clock is 300 ms behind the leader's: at my T + 1700 it is their T + 2000.
    expect(playheadAt(tl, start, T + 1_700, 300).bar).toBe(1);
  });

  it('waits at the end of a fermata bar, then continues from the next bar on the tap', () => {
    const at = playheadAt(tl, start, T + 30_000);
    expect(at).toMatchObject({ bar: 5, waiting: true, done: false });
    const next = continuePlayhead(start, T + 30_000, tl);
    expect(next.seq).toBeGreaterThan(start.seq);
    expect(playheadAt(tl, next, T + 30_100)).toMatchObject({ bar: 6, waiting: false, section: 2 });
  });

  it('a fermata on the last bar: Continue ends the song (it does not play the bar again)', () => {
    const end = buildTimeline({ chart: chart([['A', [{ chords: ['C'] }, { chords: ['G'], fermata: true }]]]) })!;
    const head = startPlayhead({ from: 'leader', songId: 's1', bpm: 120, startAt: T });
    expect(playheadAt(end, head, T + 10_000)).toMatchObject({ bar: 1, waiting: true, done: false });
    const next = continuePlayhead(head, T + 10_000, end);
    expect(playheadAt(end, next, T + 10_100)).toMatchObject({ bar: 1, waiting: false, done: true });
    expect(playheadAt(end, next, T + 14_000)).toMatchObject({ done: true });
    expect(parsePlayheadState(next)).toEqual(next);
  });

  it('re-aligns to a tapped bar: that bar starts now', () => {
    const moved = realign(start, 4, T + 1_000, tl);
    expect(playheadAt(tl, moved, T + 1_000 + 2_500)).toMatchObject({ bar: 5 });
  });

  it('Hold repeats the current section until released, then carries on', () => {
    const held = holdSection(start, T + 3_000, tl); // bar 1 of A
    expect(held.hold).toEqual([0, 3]);
    expect(held.bar).toBe(1);
    expect(held.startAt).toBe(T + 2_000);
    // 4 bars later it is bar 1 again (A, round again), not B.
    expect(playheadAt(tl, held, T + 11_000)).toMatchObject({ bar: 1, section: 0 });
    const released = releaseHold(held, T + 11_000, tl);
    expect(released.hold).toBeNull();
    expect(playheadAt(tl, released, T + 11_000 + 6_000)).toMatchObject({ bar: 4, section: 1 });
  });

  it('plays slower at a rehearsal speed, keeping its place', () => {
    const slow = setPlayheadSpeed(start, 120, 0.8, T + 3_000, tl);
    expect(slow.bpm).toBe(96);
    expect(slow.speed).toBe(0.8);
    // Bar 1 half way at T+3000; at 96 BPM a bar is 2.5 s.
    expect(playheadAt(tl, slow, T + 3_000).bar).toBe(1);
    expect(playheadAt(tl, slow, T + 3_000 + 1_300).bar).toBe(2);
  });

  it('stops, and ends past the last bar', () => {
    expect(stopPlayhead(start).on).toBe(false);
    const nofermata = buildTimeline({ chart: chart([['A', bars('C', 'G')]]) })!;
    expect(playheadAt(nofermata, start, T + 60_000)).toMatchObject({ done: true, bar: 1 });
  });

  it('follows the lyric lines', () => {
    const lyr = buildTimeline({ chart: c, lyrics: '# A\nOne\nTwo\n# B\nThree\n# C\nFour' })!;
    expect(playheadAt(lyr, start, T + 100).line).toBe(0);
    expect(playheadAt(lyr, start, T + 4_100).line).toBe(1);
    expect(playheadAt(lyr, start, T + 8_100).line).toBe(2);
  });

  it('checks a received state; anything malformed is dropped', () => {
    expect(parsePlayheadState(JSON.parse(JSON.stringify(start)))).toEqual(start);
    expect(parsePlayheadState({ ...start, hold: [3, 1] })).toBeNull();
    expect(parsePlayheadState({ ...start, bpm: 'fast' })).toBeNull();
    expect(parsePlayheadState({ ...start, from: '' })).toBeNull();
    expect(parsePlayheadState(null)).toBeNull();
  });
});

// Live-ready songs (docs/plans/live-ready-songs.md §3): a chord row is the section's progression.
describe('a chord row belongs to the sung lines after it', () => {
  const tl = (song: FixtureSong, extra: Partial<Parameters<typeof buildTimeline>[0]> = {}) =>
    buildTimeline({ lyrics: song.lyrics, bpm: song.bpm, chart: song.chart, durationSeconds: song.durationSeconds, ...extra })!;
  const spans = (t: Timeline) => t.sections.map((s) => [s.label, s.start, s.length]);

  it('row then four sung lines: the row takes no time, the lines share the section', () => {
    const t = tl(rowThenLines);
    // Verse: 4 lines (8 bars) over a 4-bar loop = 2 loops; Chorus: 2 lines (4 bars) = 1 loop.
    expect(spans(t)).toEqual([
      ['Verse', 0, 8],
      ['Chorus', 8, 4],
    ]);
    // liveLines: the row, then its lines; the row starts with the first line.
    expect(t.lines).toEqual([0, 0, 2, 4, 6, 8, 8, 10]);
  });

  it('the line lit while singing is the sung line, never the row', () => {
    const t = tl(rowThenLines);
    const head = startPlayhead({ from: 'x', songId: 'r', bpm: 120, startAt: 0 });
    // Bar 0 (0 s): line 1 ("Ferry lights…"), not the row.
    expect(playheadAt(t, head, 100).line).toBe(1);
    expect(playheadAt(t, head, 16_100).line).toBe(6);
  });

  it('a section is rounded up to whole loops', () => {
    // A 4-bar row over 3 lines (6 bars) → 8 bars.
    const t = tl({ title: 'x', bpm: 120, lyrics: '# Verse\n♪ [Am] [F] [C] [G]\nOne\nTwo\nThree' });
    expect(spans(t)).toEqual([['Verse', 0, 8]]);
    expect(t.lines.map((x) => +x.toFixed(3))).toEqual([0, 0, 2.667, 5.333]);
  });

  it('a row above each line (chords over words) gets exactly its line\'s span', () => {
    const t = tl(rowAboveEachLine);
    expect(spans(t)).toEqual([['Verse', 0, 8]]);
    expect(t.lines).toEqual([0, 0, 2, 2, 4, 4, 6, 6]);
  });

  it('a row with no sung lines after it is the section: its bars times "x2" / "(x3)"', () => {
    const t = tl(introRowTwice);
    // Intro: 4 bars x2 = 8 (not a flat 2). Verse: 1 loop. Outro "[G] | [D]  (x3)": 2 bars x3 = 6.
    expect(spans(t)).toEqual([
      ['Intro', 0, 8],
      ['Verse', 8, 4],
      ['Outro', 12, 6],
    ]);
  });

  it('bar lines and the wide gap set the loop length', () => {
    const t = tl(barsAndGaps);
    // "[E] [A] | [B] | [E]" = 3 bars, 3 lines (6 bars) = 2 loops; "[A]  [E]  [B]  [B7]" = 4 bars.
    expect(spans(t)).toEqual([
      ['Verse', 0, 6],
      ['Chorus', 6, 4],
    ]);
  });

  it('"repeat" plays the row twice; "to top" is shown, not played', () => {
    const t = tl(roadMapWords);
    expect(spans(t)).toEqual([
      ['Intro', 0, 4],
      ['Verse', 4, 4],
      ['Outro', 8, 2],
    ]);
  });

  it('the duration fit stretches the sung sections in whole loops; instrumental rows keep their bars', () => {
    // 120 BPM: 2 s a bar. 40 s = 20 bars over 12 written: Verse 13.3 → 3 loops (12), Chorus the rest (8).
    expect(spans(tl({ ...rowThenLines, durationSeconds: 40 }))).toEqual([
      ['Verse', 0, 12],
      ['Chorus', 12, 8],
    ]);
    // Intro (8) and Outro (6) are played as written; the Verse takes the rest of 30 bars (66 s) in loops of 4.
    const t = tl({ ...introRowTwice, durationSeconds: 66 });
    expect(t.sections.map((s) => s.length)).toEqual([8, 16, 6]);
  });

  it('songs with no rows, chart songs and the line timing are unchanged', () => {
    expect(spans(tl(chordsOverWords))).toEqual([
      ['Verse', 0, 4],
      ['Chorus', 4, 4],
    ]);
    const c = tl(chartSong);
    expect(c.source).toBe('chart');
    expect(c.bars.length).toBe(6);
    expect(c.cues.map((q) => q.at)).toEqual([0, 2, 4]);
    // The words' hash is the one stored before this change: saved timings stay valid.
    expect([rowThenLines, rowAboveEachLine, introRowTwice, barsAndGaps, roadMapWords].map((s) => lyricsHash(s.lyrics))).toEqual(['f0bd74e3', '169b7573', '393bf1c7', 'bc893acf', 'e0083da8']);
    const timing = { v: 1, hash: 'f0bd74e3', at: [0, 4, 8, 12, 16, 32, 32, 40], mode: 'tap' };
    const timed = tl(rowThenLines, { lineTiming: timing });
    expect(timed.timedLines).toBe(true);
    expect(timed.lines).toEqual([0, 1, 2, 3, 4, 8, 8, 10]);
  });

  it('notes after a row ("to verse", "2nd time") are shown, not played: the line is still a row', () => {
    const t = tl({ title: 'x', bpm: 120, lyrics: '# Intro\n♪ [A] [D]  to verse\n# Verse\n♪ [A] [E]  (2nd time: D instead of E)\nOne\nTwo' });
    expect(spans(t)).toEqual([
      ['Intro', 0, 2],
      ['Verse', 2, 4],
    ]);
  });
});


// Live-ready songs, part 3 (docs/plans/live-ready-songs.md §5): the lines tapped set the sections' lengths.
describe('a synced song: the sections follow the lines tapped', () => {
  const tl = (song: FixtureSong, extra: Partial<Parameters<typeof buildTimeline>[0]> = {}) =>
    buildTimeline({ lyrics: song.lyrics, bpm: song.bpm, chart: song.chart, durationSeconds: song.durationSeconds, ...extra })!;
  const spans = (t: Timeline) => t.sections.map((s) => [s.label, s.start, s.length]);
  const timing = (lyrics: string, at: number[]) => ({ v: 1, hash: lyricsHash(lyrics), at, mode: 'tap' });

  it('an arranged synced song: each section keeps the lines tapped in it, moved with it', () => {
    const lineTiming = timing(rowThenLines.lyrics, [0, 0, 16, 32, 48, 64, 64, 72]);
    const arrangement = { v: 1, order: [{ at: 1, label: null }, { at: 0, label: null }, { at: 1, label: null }] };
    const t = tl(rowThenLines, { lineTiming, arrangement });
    expect(spans(t)).toEqual([
      ['Chorus', 0, 4],
      ['Verse', 4, 16],
      ['Chorus', 20, 4],
    ]);
    // The chorus' row and lines both times through; the verse after it.
    expect(t.cues.map((c) => [c.line, c.at])).toEqual([
      [5, 0], [6, 0], [7, 2],
      [0, 4], [1, 4], [2, 8], [3, 12], [4, 16],
      [5, 20], [6, 20], [7, 22],
    ]);
  });

  it('bars per line: the last line lasts the bars given (the song ends there, not at the estimate)', () => {
    const long = tl(rowThenLines, { lineTiming: timingFromBars(rowThenLines.lyrics, [0, 2, 2, 2, 2, 0, 2, 6], 4) });
    expect(spans(long).slice(-1)[0]).toEqual(['Chorus', 8, 8]);
    const short = tl(rowThenLines, { lineTiming: timingFromBars(rowThenLines.lyrics, [0, 2, 2, 2, 2, 0, 2, 1], 4) });
    expect(spans(short).slice(-1)[0]).toEqual(['Chorus', 8, 3]);
  });

  it('a verse sung over 16 bars (not the 8 estimated): the verse is 16 bars, the chorus starts where it was tapped', () => {
    const t = tl(rowThenLines, { lineTiming: timing(rowThenLines.lyrics, [0, 0, 16, 32, 48, 64, 64, 72]) });
    expect(t.timedLines).toBe(true);
    // The last section keeps its estimated bars (its lines are tapped, not its end).
    expect(spans(t)).toEqual([
      ['Verse', 0, 16],
      ['Chorus', 16, 4],
    ]);
    expect(t.lines).toEqual([0, 0, 4, 8, 12, 16, 16, 18]);
  });

  it('a line sung just before the bar (a pickup) keeps the section on the downbeat', () => {
    // The chorus' first line at beat 4 of bar 15: the chorus starts at bar 16.
    const t = tl(rowThenLines, { lineTiming: timing(rowThenLines.lyrics, [0, 0, 16, 32, 48, 63, 63, 72]) });
    expect(spans(t)[1]).toEqual(['Chorus', 16, 4]);
    expect(t.lines[6]).toBe(15.75);
  });

  it('the song\'s length does not stretch a synced song', () => {
    const t = tl(rowThenLines, { durationSeconds: 120, lineTiming: timing(rowThenLines.lyrics, [0, 0, 16, 32, 48, 64, 64, 72]) });
    expect(spans(t)).toEqual([
      ['Verse', 0, 16],
      ['Chorus', 16, 4],
    ]);
  });

  it('"Chorus x2": the tapped lines are the first time; the second time repeats them, a span apart', () => {
    const lyrics = '# Chorus x2\nC\nD\n\n# Outro\nE';
    const t = buildTimeline({ lyrics, bpm: 120, lineTiming: timing(lyrics, [0, 8, 32]) })!;
    expect(spans(t)).toEqual([
      ['Chorus x2', 0, 4],
      ['Chorus x2', 4, 4],
      ['Outro', 8, 2],
    ]);
    expect(t.cues.map((q) => [q.line, q.at])).toEqual([
      [0, 0],
      [1, 2],
      [0, 4],
      [1, 6],
      [2, 8],
    ]);
  });

  it('a song whose first line comes after an intro on the track: the first section starts at bar 1 anyway', () => {
    const lyrics = '# Verse\nA\nB\n\n# Chorus\nC';
    const t = buildTimeline({ lyrics, bpm: 120, lineTiming: timing(lyrics, [16, 24, 40]) })!;
    expect(spans(t)).toEqual([
      ['Verse', 0, 10],
      ['Chorus', 10, 2],
    ]);
    expect(t.lines).toEqual([4, 6, 10]);
  });

  it('a section with no lines between two synced ones takes no bars', () => {
    const lyrics = '# Verse\nA\n\n# Solo\n\n# Chorus\nC';
    const t = buildTimeline({ lyrics, bpm: 120, lineTiming: timing(lyrics, [0, 32]) })!;
    expect(spans(t).map((s) => s[0])).toEqual(['Verse', 'Chorus']);
    expect(spans(t)).toEqual([
      ['Verse', 0, 8],
      ['Chorus', 8, 2],
    ]);
  });

  it('a chart song keeps its chart: the timing only places the lines (as before)', () => {
    const c = chart([['Verse', bars('C', 'F', 'G', 'C')]]);
    const lyrics = '# Verse\nOne\nTwo\nThree';
    const t = buildTimeline({ chart: c, lyrics, lineTiming: timing(lyrics, [0, 4, 8]) })!;
    expect(spans(t)).toEqual([['Verse', 0, 4]]);
    expect(t.lines).toEqual([0, 1, 2]);
  });
});
