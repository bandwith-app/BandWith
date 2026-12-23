import { describe, expect, it } from 'vitest';
import { asLineTiming, lyricsHash, validLineTiming, type LineTiming } from '../lineTiming';
import { buildTimeline, continuePlayhead, holdSection, movePause, pausedPosition, pausePlayhead, releaseHold, parsePlayheadState, playheadAt, setPlayheadSpeed, type PlayheadState, type TimelineSong } from '../playhead';
import { followContext, followFrame } from '../followTempo';
import { buildChordSync, chordFrame, chordSyncFrom, passingChords, simplifyChordSync } from '../chordSync';
import { MAX_OVERLAP_BARS, overlapPairs, overlapPlayed } from '../lineOverlap';
import { nudgeTempo, syncHere } from '../syncTempo';
import { planResume } from '../playSequence';
import { carryLineTiming } from '../lineTimingCarry';
import { timingForShown, waitingPlayhead } from '../practiceFollow';
import { meterOf } from '../meter';
import type { SongChart } from '../ireal';

/** Two singers over one band (invented): each line's last word rings into the other voice's line. */
const LYRICS = [
  '# Verse 1',
  '{v2}[G]Wait for me [D]by the river{/v2}',
  "[D]I'm on the [Em]late train home",
  '{v2}[Em]Leave the [C]porch light on{/v2}',
  '[C]Two more [G]stops to go',
].join('\n');
const CHART: SongChart = { sections: [{ label: 'Verse 1', bars: ['G', 'D', 'Em', 'C', 'G', 'G'].map((c) => ({ chords: [c] })) }] } as SongChart;
const m44 = meterOf('4/4');
const timing = (over?: [number, number][], at = [0, 5, 8, 13], lyrics = LYRICS): LineTiming => ({ v: 1, hash: lyricsHash(lyrics), at, mode: 'tap', ...(over ? { over } : {}) });
const BPM = 60; // a beat a second
const song = (over?: [number, number][], more: Partial<TimelineSong> = {}): TimelineSong => ({ chart: CHART, lyrics: LYRICS, bpm: BPM, timeSignature: '4/4', lineTiming: timing(over), ...more });
const RUN = { bpm: BPM, bar: 0, startAt: 0, hold: null } as PlayheadState;

/** What is lit on each beat (a hair after it): the lines, and the chords in them. */
const play = (s: TimelineSong, beats: number[], state: PlayheadState = RUN) => {
  const tl = buildTimeline(s)!;
  const ctx = followContext(tl, s.lyrics);
  const all = buildChordSync(ctx, s.chart, s.lyrics);
  return beats.map((b) => {
    const pos = playheadAt(tl, state, b * 1000 + 20);
    const sync = chordSyncFrom(all, (o) => overlapPlayed(o, { start: state.start, loopFrom: pos.looped ? state.hold![0] : null }));
    const f = followFrame(ctx, pos, state);
    const main = chordFrame(sync.lyric, sync, pos, { anticipation: 0 }).now;
    const held = sync.held ? chordFrame(sync.held, sync, pos, { anticipation: 0 }).now : null;
    const chart = chordFrame(sync.chart, sync, pos, { anticipation: 0 }).now;
    return { line: f.line, held: f.held ?? null, chords: [main, held].flatMap((c) => (c?.key ? [`${c.key} ${c.chord}`] : [])).sort(), now: main?.chord ?? null, band: chart?.chord ?? null };
  });
};

describe('line_timing.over: stored', () => {
  it('keeps [line, ticks] pairs, and the timing stays valid', () => {
    expect(asLineTiming(timing([[0, 3]]))!.over).toEqual([[0, 3]]);
    expect(validLineTiming(timing([[0, 3]]), LYRICS)).not.toBeNull();
  });

  it('a pair that makes no sense is dropped, never the timing', () => {
    const bad = { ...timing(), over: [[0, 3], [0, 5], [9, 2], [1, 0], [1, -2], [1.5, 2], ['2', 2], [2, NaN], null, 7] };
    expect(asLineTiming(bad)!.over).toEqual([[0, 3]]);
    expect(asLineTiming({ ...timing(), over: 'x' })).toEqual(timing());
    expect(asLineTiming({ ...timing(), over: [] })).toEqual(timing());
  });
});

describe('which lines can stay lit together', () => {
  it('neighbors sung by different voices', () => {
    expect(overlapPairs(LYRICS)).toEqual([{ line: 0, with: 1 }, { line: 1, with: 2 }, { line: 2, with: 3 }]);
  });

  it('not two lines of one voice, not a line everyone sings, not a line with both voices', () => {
    expect(overlapPairs('One\nTwo')).toEqual([]);
    expect(overlapPairs('One\n{all}Two{/all}\nThree')).toEqual([]);
    expect(overlapPairs('One {v2}and{/v2}\n{v2}Two{/v2}')).toEqual([]);
  });

  it('backing vocals on a line of their own, with the lead or with the second voice; echoes inside a line stay part of it', () => {
    expect(overlapPairs('Hold on\n{bv}(hold on, hold on){/bv}\nto the night\n{v2}to the light{/v2}\n{bv}(ooh){/bv}')).toEqual([
      { line: 0, with: 1 }, { line: 1, with: 2 }, { line: 2, with: 3 }, { line: 3, with: 4 },
    ]);
    // Brackets with no marker: one voice, one line, as always.
    expect(overlapPairs('Give me the other half (hold on, hold on)\nAnd stay')).toEqual([]);
    // Echoes marked inside the singer's line: that line already lights with them.
    expect(overlapPairs('Hold on {bv}(hold on){/bv}\n{bv}(ooh){/bv}')).toEqual([]);
  });

  it('a chord row that starts with the second line is no line between; a solo is', () => {
    expect(overlapPairs('# A\nOne\n[C] [F] [G]\n{v2}Two{/v2}')).toEqual([{ line: 0, with: 2 }]);
    expect(overlapPairs('# A\nOne\n[C] [F] [G]\n\n# B\n{v2}Two{/v2}')).toEqual([]);
  });
});

describe('two voices lit at once', () => {
  it('the first line stays lit that long after the second one starts', () => {
    const [b4, b5, b6, b7] = play(song([[0, 2]]), [4, 5, 6, 7]);
    expect([b4.line, b4.held]).toEqual(['0:0', null]);
    expect([b5.line, b5.held]).toEqual(['0:1', '0:0']);
    expect([b6.line, b6.held]).toEqual(['0:1', '0:0']);
    expect([b7.line, b7.held]).toEqual(['0:1', null]);
  });

  it('whichever voice comes in first', () => {
    const f = play(song([[1, 2]]), [7, 8, 9, 10]);
    expect(f.map((x) => [x.line, x.held])).toEqual([['0:1', null], ['0:2', '0:1'], ['0:2', '0:1'], ['0:2', null]]);
  });

  it('the lead stays lit under the backing vocals, and they stay lit under the lead', () => {
    const lyrics = LYRICS.replace(/v2\}/g, 'bv}');
    const f = play(song(undefined, { lyrics, lineTiming: timing([[0, 2], [1, 2]], undefined, lyrics) }), [5, 6, 7, 8, 9, 10]);
    expect(f.map((x) => [x.line, x.held])).toEqual([['0:1', '0:0'], ['0:1', '0:0'], ['0:1', null], ['0:2', '0:1'], ['0:2', '0:1'], ['0:2', null]]);
    // The chords are the ones two singers would have.
    expect(f.map((x) => x.chords)).toEqual(play(song([[0, 2], [1, 2]]), [5, 6, 7, 8, 9, 10]).map((x) => x.chords));
  });

  it('never three: a third line turns the oldest off', () => {
    const f = play(song([[0, 8], [1, 2]]), [7, 8]);
    expect(f.map((x) => [x.line, x.held])).toEqual([['0:1', '0:0'], ['0:2', '0:1']]);
  });

  it('both from the same moment', () => {
    const f = play(song(undefined, { lineTiming: timing([[0, 4]], [0, 0, 8, 13]) }), [0, 3, 4]);
    expect(f.map((x) => [x.line, x.held])).toEqual([['0:1', '0:0'], ['0:1', '0:0'], ['0:1', null]]);
  });

  it('counted from the second line, so it follows a new sync', () => {
    const f = play(song(undefined, { lineTiming: timing([[0, 2]], [0, 6, 9, 14]) }), [5, 6, 7, 8]);
    expect(f.map((x) => x.held)).toEqual([null, '0:0', '0:0', null]);
  });

  it('nothing when the lines are now sung by one voice', () => {
    const one = LYRICS.replace(/\{\/?v2\}/g, '');
    expect(play(song([[0, 2]], { lyrics: one }), [5]).map((x) => x.held)).toEqual([null]);
  });

  it('in the band\'s own order, only while the two lines are still next to each other', () => {
    const lyrics = '# Verse\nOne more night\n{v2}Down the shore{/v2}\n\n# Bridge\nHold the line\n\n# Chorus\n{v2}Sing it out{/v2}';
    const chart = { sections: ['Verse', 'Bridge', 'Chorus'].map((label) => ({ label, bars: [{ chords: ['C'] }, { chords: ['F'] }] })) } as SongChart;
    const base = { chart, lyrics, lineTiming: timing([[0, 2], [1, 2]], [0, 4, 8, 16], lyrics) };
    const tl = (order: number[]) => buildTimeline(song(undefined, { ...base, arrangement: { v: 1, order: order.map((at) => ({ at, label: ['Verse', 'Bridge', 'Chorus'][at] })) } }))!;
    expect(buildTimeline(song(undefined, base))!.overlaps!.map((o) => [o.line, o.with])).toEqual([[0, 1], [1, 2]]);
    const out = tl([0, 2, 1]);
    if (out.arranged) expect(out.overlaps!.map((o) => [o.line, o.with])).toEqual([[0, 1]]);
    else throw new Error('the arrangement was not applied');
  });

  it('"Chorus x2" with no chart: both times through', () => {
    const lyrics = '# Chorus x2\nOver the bridge\n{v2}Over the bridge{/v2}';
    const tl = buildTimeline({ lyrics, bpm: BPM, timeSignature: '4/4', lineTiming: { v: 1, hash: lyricsHash(lyrics), at: [0, 8], mode: 'bars', bars: [2, 6], over: [[0, 2]] } })!;
    expect(tl.overlaps).toHaveLength(2);
  });
});

describe('each line its own chords', () => {
  it('today the cut line lights its Em two beats early; overlapped, it lands on the band\'s Em', () => {
    const lit = (over?: [number, number][]) => play(song(over), [6, 7, 8, 9]).map((x) => x.chords);
    expect(lit()[0]).toContain('0:1:1 Em');
    const both = lit([[1, 3]]);
    expect(both[0]).toEqual(['0:1:0 D']);
    expect(both[2]).toEqual(['0:1:1 Em', '0:2:0 Em']);
    expect(both[3]).toEqual(['0:1:1 Em', '0:2:0 Em']);
  });

  it('while two lines are lit, no chord is lit that the band is not playing', () => {
    const f = play(song([[0, 3], [1, 5], [2, 6]]), Array.from({ length: 24 }, (_, b) => b));
    for (const [b, x] of f.entries()) if (x.held) for (const c of x.chords) expect(c.split(' ')[1], `beat ${b}`).toBe(x.band);
  });

  it('NOW reads one chord, the one lit, with no gap where only the first line has it', () => {
    const f = play(song([[0, 3], [1, 5]]), [5, 6, 7, 8, 9, 10, 11]);
    for (const x of f) expect(x.now).toBe(x.band);
  });

  it('the lyric sequence stays in order, one chord at a time', () => {
    const s = song([[0, 3], [1, 5], [2, 6]]);
    const sync = buildChordSync(followContext(buildTimeline(s)!, LYRICS), CHART, LYRICS);
    for (let i = 1; i < sync.lyric.length; i++) expect(sync.lyric[i].tick).toBeGreaterThanOrEqual(sync.lyric[i - 1].end - 1e-9);
  });

  it('simplified chords: a chord cut in two by the second line is not a passing one', () => {
    const s = song([[1, 4]], { lineTiming: timing([[1, 4]], [0, 5, 9, 13]) });
    const sync = buildChordSync(followContext(buildTimeline(s)!, LYRICS), CHART, LYRICS);
    expect(passingChords(sync).lyric.has('0:1:1')).toBe(false);
    expect(simplifyChordSync(sync).held).toBeTruthy();
  });

  it('a chord row that starts with the second line does not cut the first line\'s chord', () => {
    const lyrics = '# Verse\n[C]Over the [F]bridge\n\n# Chorus\n[F] | [C] | [G]\n{v2}Down to the [C]shore{/v2}';
    const chart = { sections: [{ label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }] }, { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['C'] }] }] } as SongChart;
    const s = song(undefined, { chart, lyrics, lineTiming: { v: 1, hash: lyricsHash(lyrics), at: [0, 8, 8], mode: 'tap', over: [[0, 4]] } });
    expect(play(s, [8, 9, 11]).map((x) => [x.held, x.now])).toEqual([['0:0', 'F'], ['0:0', 'F'], ['0:0', 'F']]);
  });

  it('with no chart: a chord row goes on under the second line, and the first keeps only what agrees', () => {
    const lyrics = '# Verse\n[C] | [F] | [G] | [C]\n{v2}Wait for me [F]there{/v2}\nOn my way home';
    const at = [0, 0, 8];
    const s = { lyrics, bpm: BPM, timeSignature: '4/4', lineTiming: { v: 1, hash: lyricsHash(lyrics), at, mode: 'bars', bars: [0, 2, 2], over: [[1, 4]] } };
    const without = { ...s, lineTiming: { ...s.lineTiming, over: undefined } };
    const f = play(s, [8, 9, 12]);
    expect(f.map((x) => x.held)).toEqual(['0:1', '0:1', null]);
    expect(f.map((x) => x.now)).toEqual(play(without, [8, 9, 12]).map((x) => x.now));
    for (const x of f) expect(new Set(x.chords.map((c) => c.split(' ')[1])).size).toBe(1);
  });

  /** Two chords a line, a bar each, four beats of the next singer on top of the end of each line. */
  const PAIRS = '# Verse\n[Am]Late again on the [F]Hudson Line\n{v2}[C]Wait for me by the [G]river{/v2}\n[Am]I can see your [F]kitchen light\n{v2}[C]Leave the porch light [G]on{/v2}';
  const sevenths = { sections: [{ label: 'Verse', bars: ['Am7', 'Fmaj7', 'C7', 'G7', 'Am7', 'Fmaj7', 'C7', 'G7'].map((c) => ({ chords: [c] })) }] } as SongChart;
  it.each([
    ['no chart', undefined],
    ['a chart that names them another way', sevenths],
  ])('%s: until the other voice comes in, each line lights its chords as it does alone', (_, chart) => {
    const pairs = (over?: [number, number][]) => ({ chart, lyrics: PAIRS, bpm: BPM, timeSignature: '4/4', lineTiming: timing(over, [0, 8, 16, 24], PAIRS) }) as TimelineSong;
    const beats = Array.from({ length: 32 }, (_x, b) => b);
    const alone = play(pairs(), beats);
    const both = play(pairs([[0, 4], [1, 4], [2, 6]]), beats);
    expect(new Set(alone.flatMap((x) => x.chords)).size).toBe(8);
    for (const b of beats) {
      expect(both[b].now, `beat ${b}`).toBe(alone[b].now);
      if (!both[b].held) expect(both[b].chords, `beat ${b}`).toEqual(alone[b].chords);
    }
  });

  /** A chart (a chord a bar) under two or three lines, alone and with the second voice coming in on top. */
  const under = (bars: string[], lines: string[], at: number[], over: [number, number][], beats: number[]) => {
    const lyrics = ['# Verse', ...lines].join('\n');
    const chart = { sections: [{ label: 'Verse', bars: bars.map((c) => ({ chords: [c] })) }] } as SongChart;
    const s = (o?: [number, number][]) => ({ chart, lyrics, bpm: BPM, timeSignature: '4/4', lineTiming: timing(o, at, lyrics) }) as TimelineSong;
    return { alone: play(s(), beats), both: play(s(over), beats) };
  };

  it('the second voice, once it sings alone again, keeps a chord the chart leaves', () => {
    const { alone, both } = under(['C', 'C', 'G', 'Am', 'F', 'F'], ['[C]Wait for me there', '{v2}[G]by the river all night long{/v2}'], [0, 8], [[0, 2]], [9, 11, 13, 15]);
    expect(both.map((x) => x.now)).toEqual(['G', 'G', 'G', 'G']);
    expect(both.map((x) => x.now)).toEqual(alone.map((x) => x.now));
  });

  it('a chord that opens a line doesn\'t move to where the next singer\'s chart plays it', () => {
    const { alone, both } = under(['Am', 'Am', 'F', 'C'], ['[F]Wait for me [G]there', '{v2}[F]by the [C]river{/v2}'], [0, 8], [[0, 4]], [1, 3, 6, 7]);
    expect(both.map((x) => x.now)).toEqual(['F', 'F', 'G', 'G']);
    expect(both.map((x) => x.now)).toEqual(alone.map((x) => x.now));
  });

  it('a chord the band already plays under its word, also spelled another way, doesn\'t wait for the other voice', () => {
    const river = under(['C', 'Fmaj7', 'F', 'G'], ['[C]Wait for me [F]there', '{v2}[F]by the river [G]bend{/v2}'], [0, 8], [[0, 4]], [6.5, 7, 8, 9]);
    expect(river.both.map((x) => x.now)).toEqual(['F', 'F', 'F', 'F']);
    const early = under(['C', 'Fmaj7', 'F', 'G'], ['[C]Wait for [F]me there tonight again', '{v2}[F]by the river [G]bend{/v2}'], [0, 8], [[0, 4]], [3, 5, 7, 8]);
    expect(early.both.map((x) => x.now)).toEqual(['F', 'F', 'F', 'F']);
    const late = under(['C', 'C', 'F', 'F'], ['Wait for [C]me there', '{v2}by the [F]river{/v2}'], [1, 4], [[0, 2]], [3, 4, 5]);
    expect(late.alone[0].now).toBe('C');
    expect(late.both.map((x) => x.now)).toEqual(['C', 'C', 'C']);
  });

  it('the second voice is not dark while the two are lit, when the chart plays its chord only later', () => {
    const { alone, both } = under(['C', 'Fmaj7', 'F', 'G'], ['[C]Wait for me', '{v2}[F]there by the river{/v2}', '[G]bend'], [0, 4, 8], [[0, 2], [1, 4]], [4, 5, 6, 7]);
    expect(both.map((x) => x.now)).toEqual(['F', 'F', 'F', 'F']);
    expect(both.map((x) => x.now)).toEqual(alone.map((x) => x.now));
  });

  it('three lines one after the other on one chord, the last tapped late: the second keeps its chord', () => {
    const { both } = under(['C', 'C', 'F', 'F'], ['[C]One more night', '{v2}[C]down the shore{/v2}', '[C]by the river'], [0, 4, 6.1], [[0, 2.1], [1, 2]], [5, 6.3, 7]);
    expect(both.map((x) => x.chords)).toEqual([['0:0:0 C', '0:1:0 C'], ['0:1:0 C', '0:2:0 C'], ['0:1:0 C', '0:2:0 C']]);
  });

  it('the band moves to another spelling of the chord (G, then G7): it stays lit; to its minor, it doesn\'t', () => {
    const at = (b: string) => under(['C', b, 'C', 'C'], ['[C]Wait for me there', '{v2}[G]down by the river{/v2}'], [0, 4], [[0, 4]], [4, 5, 6, 7]);
    const two = (last: string) => {
      const lyrics = '# Verse\n[C]Wait for me there\n{v2}[G]down by the river{/v2}';
      const chart = { sections: [{ label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['G', last] }, { chords: ['C'] }, { chords: ['C'] }] }] } as SongChart;
      return play({ chart, lyrics, bpm: BPM, timeSignature: '4/4', lineTiming: timing([[0, 4]], [0, 4], lyrics) }, [4, 5, 6, 7]).map((x) => x.now);
    };
    expect(at('G').both.map((x) => x.now)).toEqual(['G', 'G', 'G', 'G']);
    expect(two('G7')).toEqual(['G', 'G', 'G', 'G']);
    expect(two('Gm')).toEqual(['G', 'G', null, null]);
  });

  it('an overlap that ends with the song, in the band\'s own order: the first line keeps its chord', () => {
    const lyrics = '# Verse\nla la\n# Chorus\n[G]one two\n{v2}[G]down there{/v2}';
    const chart = { sections: [{ label: 'Verse', bars: [{ chords: ['F'] }] }, { label: 'Chorus', bars: [{ chords: ['G'] }, { chords: ['G'] }] }] } as SongChart;
    const s = { chart, lyrics, bpm: BPM, timeSignature: '3/4', arrangement: { v: 1, order: [0, 1, 1].map((at) => ({ at, label: ['Verse', 'Chorus'][at] })) }, lineTiming: { v: 1, hash: lyricsHash(lyrics), at: [0, 3, 8], mode: 'tap', over: [[1, 1]] } } as unknown as TimelineSong;
    expect(play(s, [9, 11, 13]).map((x) => x.now)).toEqual(['G', 'G', 'G']);
  });

  it('the second voice tapped half a beat late: its chord is on the beat, and the first one\'s goes off there', () => {
    const { both } = under(['C', 'C', 'G', 'G'], ['[C]Wait for me there', '{v2}[G]by the river{/v2}'], [0, 8.5], [[0, 3]], [7, 8.2, 8.4, 9]);
    expect(both.map((x) => x.chords)).toEqual([['0:0:0 C'], ['0:1:0 G'], ['0:1:0 G'], ['0:1:0 G']]);
  });
});

describe('a song with no overlaps', () => {
  it('has no new field anywhere', () => {
    const s = song();
    const tl = buildTimeline(s)!;
    const ctx = followContext(tl, LYRICS);
    expect('overlaps' in tl).toBe(false);
    expect('held' in buildChordSync(ctx, CHART, LYRICS)).toBe(false);
    const pos = playheadAt(tl, RUN, 5_020);
    expect('held' in pos).toBe(false);
    expect('held' in followFrame(ctx, pos, RUN)).toBe(false);
  });
});

describe('the overlap follows its lines', () => {
  it('a word corrected: kept; a line put between them, or one gone: dropped', () => {
    const saved = timing([[0, 2], [2, 3]]);
    expect(carryLineTiming(LYRICS, LYRICS.replace('late train', 'last train'), saved)!.timing.over).toEqual([[0, 2], [2, 3]]);
    const between = LYRICS.replace("[D]I'm on", "Nobody told me so\n[D]I'm on");
    expect(carryLineTiming(LYRICS, between, saved)!.timing.over).toEqual([[3, 3]]);
    const gone = LYRICS.split('\n').filter((l) => !l.includes('Wait for me')).join('\n');
    expect(carryLineTiming(LYRICS, gone, saved)!.timing.over).toEqual([[1, 3]]);
  });

  it('bars per line too', () => {
    const saved: LineTiming = { ...timing([[0, 2]], [0, 4, 8, 12]), mode: 'bars', bars: [1, 1, 1, 2] };
    expect(carryLineTiming(LYRICS, LYRICS.replace('late train', 'last train'), saved)!.timing.over).toEqual([[0, 2]]);
  });

  it('Practice, where a chord row joins the line under it: the lines are counted as shown', () => {
    const raw = '# Verse\n[C]   [F]\nWait for me there\n{v2}On my way home{/v2}';
    const shown = '# Verse\n[C]Wait for me [F]there\n{v2}On my way home{/v2}';
    const t = timingForShown({ v: 1, hash: lyricsHash(raw), at: [0, 0, 8], mode: 'tap', over: [[1, 2]] }, raw, shown) as LineTiming;
    expect(t.at).toEqual([0, 8]);
    expect(t.over).toEqual([[0, 2]]);
  });
});

describe('across two parts of the song', () => {
  // Verse: 2 bars. Chorus: 2 bars. Solo: 2 bars, no words.
  const L = '# Verse\n[G]Hold the door [D]for me\n# Chorus\n{v2}[C]Almost [G]home{/v2}';
  const C = { sections: [
    { label: 'Verse', bars: [{ chords: ['G'] }, { chords: ['D'] }] },
    { label: 'Chorus', bars: [{ chords: ['C'] }, { chords: ['G'] }] },
    { label: 'Solo', bars: [{ chords: ['Em'] }, { chords: ['F'] }] },
  ] } as SongChart;
  const two = (more: Partial<TimelineSong> = {}): TimelineSong => ({ chart: C, lyrics: L, bpm: BPM, timeSignature: '4/4', lineTiming: timing([[0, 2]], [0, 8], L), ...more });
  const from = (bar: number, hold: [number, number] | null = null) => ({ ...RUN, bar, hold, on: true, seq: 1, from: 'me', songId: null, speed: 1, start: bar }) as PlayheadState;
  const tl = buildTimeline(two())!;
  const playing = { ...from(0), start: undefined } as PlayheadState;

  it('played through, the verse’s line stays lit into the chorus', () => {
    expect(play(two(), [8, 9, 10]).map((x) => x.held)).toEqual(['0:0', '0:0', null]);
  });

  it('started at the chorus, or counting in to it: nobody is singing the verse’s line', () => {
    expect(play(two(), [-2, 0, 1], from(2)).map((x) => [x.held, x.chords.filter((c) => c.startsWith('0:')).length])).toEqual([[null, 0], [null, 0], [null, 0]]);
  });

  it('the chorus held: the verse’s line isn’t lit again on every pass', () => {
    expect(play(two(), [0, 1, 8, 9, 16], from(2, [2, 3])).map((x) => [x.held, x.chords.filter((c) => c.startsWith('0:')).length])).toEqual(Array(5).fill([null, 0]));
    // Both parts held: it is sung every time.
    expect(play({ ...two(), chart: { sections: [{ label: 'Verse', bars: [...C.sections[0].bars, ...C.sections[1].bars] }] } as SongChart }, [8, 24], from(0, [0, 3])).map((x) => x.held)).toEqual(['0:0', '0:0']);
  });

  it('the tempo tapped, another speed, Hold or Sync here on the beat while both are lit: nothing goes off', () => {
    const at = 9_200; // a beat into the chorus
    const lit = (s: PlayheadState) => playheadAt(tl, s, at + 50).held;
    expect(lit(playing)).toBe(0);
    expect(lit(nudgeTempo(playing, tl, 61, at))).toBe(0);
    expect(lit(setPlayheadSpeed(playing, 60, 0.9, at, tl))).toBe(0);
    expect(lit(syncHere(playing, tl, 2, at))).toBe(0);
    const held = holdSection(playing, at, tl);
    expect(lit(held)).toBe(0);
    // The next pass of the held chorus: only the chorus.
    expect(playheadAt(tl, held, at + 8_000).held).toBeUndefined();
  });

  it('a change sent on a later pass of a held chorus doesn’t bring the verse’s line back', () => {
    const held = holdSection(playing, 9_200, tl);
    const at = 17_100; // the second pass, a beat in
    expect(playheadAt(tl, held, at).held).toBeUndefined();
    for (const s of [nudgeTempo(held, tl, 61, at), setPlayheadSpeed(held, 60, 0.9, at, tl), releaseHold(held, at, tl), syncHere(held, tl, 2, at)]) expect(playheadAt(tl, s, at + 50).held).toBeUndefined();
    // The tempo tapped a hair before the loop's end lands on its first beat.
    expect(playheadAt(tl, nudgeTempo(held, tl, 61, 15_950), 16_300).held).toBeUndefined();
  });

  it('a jump inside the first part, held: on its next pass the band sang it from the top', () => {
    const s = song([[0, 3]]);
    const t = buildTimeline(s)!;
    const held = { ...RUN, bar: 1, startAt: 4_000, start: 1, hold: [0, t.bars.length - 1] } as PlayheadState;
    const at = t.bars.length * 4_000 + 500; // the second pass
    expect(playheadAt(t, held, at).looped).toBe(true);
    const next = releaseHold(held, at, t);
    expect(overlapPlayed(t.overlaps![0], { start: next.start })).toBe(true);
  });

  it('a chord spelled another way in the words than in the chart stays lit, also tapped a little late', () => {
    const chart = { sections: [C.sections[0], { label: 'Chorus', bars: [{ chords: ['Dm7'] }, { chords: ['Am7'] }] }] } as SongChart;
    const words = L.replace('[C]Almost [G]home', '[Dm]Almost [Am]home');
    for (const late of [0, 0.02, 0.13, 0.5, 1]) {
      const got = play(two({ chart, lyrics: words, lineTiming: timing([[0, 3]], [0, 8 + late], words) }), [9.2, 10]);
      expect(got.map((x) => x.now), `${late} late`).toEqual(['Dm', 'Dm']);
    }
  });

  it('a fermata at the end of the verse, then Continue: the overlap plays', () => {
    const wait = { ...tl, bars: tl.bars.map((b, i) => (i === 1 ? { ...b, hold: 'fermata' as const } : b)) } as typeof tl;
    const on = continuePlayhead(playing, 12_000, wait);
    expect(on.bar).toBe(2);
    expect(playheadAt(wait, on, 12_500).held).toBe(0);
  });

  it('Sync here on another part: from there on, on every phone', () => {
    const far = syncHere(playing, tl, 2, 1_000);
    expect(far.start).toBe(2);
    expect(parsePlayheadState(JSON.parse(JSON.stringify(far)))).toEqual(far);
    expect(playheadAt(tl, far, 1_500).held).toBeUndefined();
    // Back to the top: all of it again.
    expect('start' in syncHere(far, tl, 0, 6_000)).toBe(false);
  });

  it('a line sung before bar 1 overlaps too', () => {
    const s = two({ lineTiming: timing([[0, 3]], [-2, 0], L), chart: { sections: [{ label: 'Verse', bars: C.sections.flatMap((x) => x.bars) }] } as SongChart });
    const t = buildTimeline(s)!;
    if (t.overlaps) expect(playheadAt(t, playing, 1_000).held).toBe(0);
    expect(t.overlaps).toHaveLength(1);
  });

  it('the second line a little after the part’s downbeat, as tapped lines are: the first one keeps its own chords', () => {
    const words = L.replace('[D]for me', '[D]for [C]me').replace('[C]Almost', '[C]Almost there').replace(' [G]home', ' home');
    const late = (ticks: number) => play(two({ lyrics: words, lineTiming: timing([[0, 3]], [0, 8 + ticks], words) }), [7, 8.3, 9.3]).map((x) => x.chords.filter((c) => c.startsWith('0:')));
    expect(late(0)).toEqual([['0:0:1 D'], ['0:0:2 C'], ['0:0:2 C']]);
    expect(late(0.13)).toEqual(late(0));
    expect(late(1)).toEqual(late(0));
  });

  it('a solo between them in the band’s own order: the verse ends with the verse', () => {
    const s = two({ arrangement: { v: 1, order: [{ at: 0, label: 'Verse' }, { at: 2, label: 'Solo' }, { at: 1, label: 'Chorus' }] } as TimelineSong['arrangement'] });
    const without = { ...s, lineTiming: timing(undefined, [0, 8], L) };
    const beats = Array.from({ length: 24 }, (_, i) => i);
    expect(play(s, beats)).toEqual(play(without, beats));
    expect(play(s, [9, 13]).map((x) => x.chords)).toEqual([[], []]);
  });

  it('a solo between them as written: the verse’s last chord doesn’t ring through it', () => {
    const order = { sections: [C.sections[0], C.sections[2], C.sections[1]] } as SongChart;
    const got = play(two({ chart: order, lineTiming: timing([[0, 2]], [0, 16], L) }), [4, 8, 12, 15, 16]);
    expect(got.map((x) => x.chords)).toEqual([['0:0:1 D'], [], [], [], ['1:0:0 C']]);
  });
});

/** What the Together switch saves: 8 bars, so the line after the second is what turns the first off. */
describe('as long as it can (Together)', () => {
  const MAX = MAX_OVERLAP_BARS * 4;
  const bars = (...c: string[]) => c.map((x) => ({ chords: [x] }));
  const made = (lyrics: string, at: number[], sections: SongChart['sections'], over: [number, number][] | undefined = [[0, MAX]], more: Partial<TimelineSong> = {}): TimelineSong => ({ chart: { sections } as SongChart, lyrics, bpm: BPM, timeSignature: '4/4', lineTiming: timing(over, at, lyrics), ...more });
  const nth = (id: string | null) => (id === null ? null : Number(id.split(':')[1]));
  const heldOf = (s: TimelineSong, beats: number[]) => play(s, beats).map((x) => nth(x.held));

  it('until the line after the second one starts, on every pair', () => {
    const got = play(song([[0, MAX], [1, MAX], [2, MAX]]), [0, 5, 7, 8, 12, 13, 20]);
    expect(got.map((x) => [nth(x.line), nth(x.held)])).toEqual([[0, null], [1, 0], [1, 0], [2, 1], [2, 1], [3, 2], [3, 2]]);
  });

  it('a chord in the words the chart doesn’t have: the chords after it still light on time', () => {
    const words = '# Verse\n{v1}[C]Hold me [Am]in the [G]morning{/v1}\n{v2}[F]Hold me in the [C]evening{/v2}';
    const chart = [{ label: 'Verse', bars: bars('C', 'G', 'F', 'C', 'Am', 'G', 'C', 'C') }] as SongChart['sections'];
    const beats = [1, 3, 5, 7];
    const alone = play(made(words, [0, 8], chart, []), beats).map((x) => x.now);
    expect(alone[2]).toBe('G');
    expect(play(made(words, [0, 8], chart), beats).map((x) => x.now)).toEqual(alone);
  });

  describe('a part with no words after the pair', () => {
    const words = '# Chorus\n{v1}[C]Hold me in the [G]morning{/v1}\n{v2}[Am]Hold me in the [F]evening{/v2}';
    const chorus = { label: 'Chorus', bars: bars('C', 'G', 'Am', 'F') };
    it.each(['Solo', 'Outro'])('%s: the first line goes off with the part, the second one stays as today', (label) => {
      const chart = [chorus, { label, bars: bars('C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F') }] as SongChart['sections'];
      const s = made(words, [0, 8], chart);
      expect(heldOf(s, [8, 12, 15])).toEqual([0, 0, 0]);
      const beats = Array.from({ length: 32 }, (_, i) => 16 + i);
      expect(play(s, beats)).toEqual(play(made(words, [0, 8], chart, []), beats));
    });

    it('and the next part has words again', () => {
      const more = `${words}\n# Verse\n{v1}[C]Back on the train{/v1}`;
      const chart = [chorus, { label: 'Solo', bars: bars('C', 'G') }, { label: 'Verse', bars: bars('C', 'C') }] as SongChart['sections'];
      expect(heldOf(made(more, [0, 8, 24], chart), [9, 15, 16, 20, 24])).toEqual([0, 0, null, null, null]);
    });

    it('the second line opens its part a little early: both stay lit in it', () => {
      const early = '# Verse\n{v1}[C]Hold me in the [G]morning{/v1}\n# Chorus\n{v2}[Am]Hold me in the [F]evening{/v2}';
      const chart = [{ label: 'Verse', bars: bars('C', 'G') }, { label: 'Chorus', bars: bars('Am', 'F', 'Am', 'F') }] as SongChart['sections'];
      expect(heldOf(made(early, [0, 6], chart), [6, 8, 12])).toEqual([0, 0, 0]);
    });
  });

  it('a part whose only line was tapped a little early has words: both stay lit in it', () => {
    const words = '# Verse\n{v1}[C]Hold me in the [G]morning{/v1}\n{v2}[Am]Hold me in the [F]evening{/v2}';
    const chart = [{ label: 'A', bars: bars('C', 'G') }, { label: 'B', bars: bars('Am', 'F') }] as SongChart['sections'];
    for (const at of [7.6, 7.8, 8, 8.2]) expect(heldOf(made(words, [0, at], chart), [9, 12, 15]), `at ${at}`).toEqual([0, 0, 0]);
  });

  it('a part of one bar, tapped a little late, then a solo: the first line goes off with the solo', () => {
    const words = '# Chorus\n{v1}[C]Hold me in the [G]morning{/v1}\n# Tag\n{v2}[Am]Hold me{/v2}';
    const chart = [{ label: 'Chorus', bars: bars('C', 'G') }, { label: 'Tag', bars: bars('Am') }, { label: 'Solo', bars: bars('C', 'G', 'Am', 'F') }] as SongChart['sections'];
    for (const at of [8, 8.1]) expect(heldOf(made(words, [0, at], chart), [9, 11, 12, 16, 20]), `at ${at}`).toEqual([0, 0, null, null, null]);
  });

  it('three voices one after the other: never three lines, never none; the oldest goes off', () => {
    const words = '# Verse\n[C]Late again\n{v2}[G]Wait for me{/v2}\n{bv}[Am]On the line{/bv}\n[F]Almost home';
    const chart = [{ label: 'Verse', bars: bars('C', 'G', 'Am', 'F', 'F') }] as SongChart['sections'];
    const got = play(made(words, [0, 4, 8, 12], chart, [[0, MAX], [1, MAX], [2, MAX]]), Array.from({ length: 18 }, (_, i) => i));
    expect(got.map((x) => [nth(x.line), nth(x.held)]).filter((x, i, a) => String(x) !== String(a[i - 1]))).toEqual([[0, null], [1, 0], [2, 1], [3, 2]]);
  });
});

/** Pause and Resume (Practice, rehearsals): the band goes on from the start of the bar, with the lines that were lit. */
describe('paused while two lines are lit', () => {
  const words = '# Verse\n[C]Late again\n{v2}[G]Wait for me{/v2}\n[Am]On the line\n# Chorus\n{v2}[F]Almost home{/v2}\n[C]Hold on';
  const bars = (...c: string[]) => c.map((x) => ({ chords: [x] }));
  const chart = { sections: [{ label: 'Verse', bars: bars('C', 'C', 'G', 'G', 'Am', 'Am') }, { label: 'Chorus', bars: bars('F', 'F', 'C', 'C') }] } as SongChart;
  const at = [0, 8, 16, 24, 32];
  const max = MAX_OVERLAP_BARS * 4;
  const tl = buildTimeline({ chart, lyrics: words, bpm: BPM, timeSignature: '4/4', lineTiming: timing([[0, max], [1, max], [2, max], [3, max]], at, words) })!;
  const playing = { ...RUN, seq: 1, on: true, from: 'x', songId: null, speed: 1 } as PlayheadState;
  /** Paused at `beat`; the line lit beside while it waits, and in the first beat after Resume. */
  const around = (state: PlayheadState, beat: number, move?: number) => {
    const before = playheadAt(tl, state, beat * 1000).held;
    let paused = pausePlayhead(state, beat * 1000, tl);
    if (move != null) paused = movePause(paused, move, tl);
    const sent = parsePlayheadState(JSON.parse(JSON.stringify(paused)))!;
    const plan = planResume({ from: 'y', state: sent, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
    return [before, pausedPosition(tl, sent).held, playheadAt(tl, plan.playhead, plan.startAt + 500).held];
  };

  it('both stay lit while it waits, and after Resume', () => {
    expect(around(playing, 10)).toEqual([0, 0, 0]);
    expect(around(playing, 14.5)).toEqual([0, 0, 0]);
  });

  it('the band had jumped to the second line: only that one, before and after', () => {
    expect(around(syncHere(playing, tl, 4, 1_000), 3)).toEqual([undefined, undefined, undefined]);
  });

  it('on a later pass of a Hold: the line before the held part doesn’t come back', () => {
    const held = holdSection(playing, 25_000, tl);
    expect(around(held, 25.5)).toEqual([2, 2, 2]);
    expect(around(held, 41)).toEqual([undefined, undefined, undefined]);
  });

  it('the Hold goes on after Resume: the line before the held part is lit only on the pass it was sung in', () => {
    const held = holdSection(playing, 25_000, tl);
    const later = (beat: number, after: number) => {
      const paused = parsePlayheadState(JSON.parse(JSON.stringify(pausePlayhead(held, beat * 1000, tl))))!;
      expect(paused.hold).toEqual([6, 9]);
      const { playhead, startAt } = planResume({ from: 'y', state: paused, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
      return playheadAt(tl, playhead, startAt + after * 1000 + 500).held;
    };
    // First pass: both lit. Sixteen beats later the part starts again: the line before it isn't sung.
    expect([later(25.5, 0), later(25.5, 16)]).toEqual([2, undefined]);
    // Paused on the second pass: not lit after Resume, nor on the next one.
    expect([later(41, 0), later(41, 16)]).toEqual([undefined, undefined]);
    // Let go while paused, on the second pass: still not.
    const free = releaseHold(pausePlayhead(held, 41_000, tl), 0, tl);
    expect(pausedPosition(tl, free).held).toBeUndefined();
    const freed = planResume({ from: 'y', state: free, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
    expect(freed.playhead.hold).toBeNull();
    expect(playheadAt(tl, freed.playhead, freed.startAt - 500).held).toBeUndefined();
    expect(playheadAt(tl, freed.playhead, freed.startAt + 500).held).toBeUndefined();
    // Let go on the first pass: it was sung, so it is lit again.
    const first = releaseHold(pausePlayhead(held, 25_500, tl), 0, tl);
    const again = planResume({ from: 'y', state: first, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
    expect([pausedPosition(tl, first).held, playheadAt(tl, again.playhead, again.startAt + 500).held]).toEqual([2, 2]);
  });

  it('where the band jumped to never changes the line itself, only the one beside it (what Resume’s count-in scrolls to)', () => {
    for (let bar = 0; bar < tl.bars.length; bar++) {
      const line = pausedPosition(tl, { bpm: BPM, bar }).line;
      for (let start = 0; start <= bar; start++) expect(pausedPosition(tl, { bpm: BPM, bar, start }).line).toBe(line);
    }
  });

  it('another place to resume from is a jump: the second line alone; from the top, all of it again', () => {
    expect(around(playing, 20, 2).slice(1)).toEqual([undefined, undefined]);
    // Moved inside the bar it is paused in: the same place.
    expect(around(playing, 10, 2.5).slice(1)).toEqual([0, 0]);
    // After a jump further on, back to the first line: the two of them light when they come.
    const far = movePause(pausePlayhead(syncHere(playing, tl, 6, 1_000), 3_000, tl), 0, tl);
    const plan = planResume({ from: 'y', state: far, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
    expect(playheadAt(tl, plan.playhead, plan.startAt + 9_000).held).toBe(0);
    const near = movePause(pausePlayhead(syncHere(playing, tl, 6, 1_000), 3_000, tl), 1, tl);
    const next = planResume({ from: 'y', state: near, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
    expect(playheadAt(tl, next.playhead, next.startAt + 5_000).held).toBe(0);
  });
});

/** Tapped a little after the downbeat, as a tap often is. */
describe('paused on a line that starts just after its bar', () => {
  const at = [0, 8.2, 16.2, 24];
  const words = ['# Verse', '[C]Late again', '{v2}[G]Wait for me{/v2}', '[Am]On the line', '[F]Almost home'].join('\n');
  const chart = { sections: [{ label: 'Verse', bars: ['C', 'C', 'G', 'G', 'Am', 'Am', 'F', 'F'].map((c) => ({ chords: [c] })) }] } as SongChart;
  const max = MAX_OVERLAP_BARS * 4;
  const build = (over?: [number, number][]) => buildTimeline({ chart, lyrics: words, bpm: 120, timeSignature: '4/4', lineTiming: timing(over, at, words) })!;
  const lit = (p: { line: number; held?: number }) => [p.held ?? null, p.line];
  it.each([
    ['one voice', undefined, 2, [null, 1]],
    ['two lit', [[0, max], [1, max]] as [number, number][], 2, [0, 1]],
    ['one voice, further on', undefined, 4, [null, 2]],
  ])('%s: the same while paused, all through the count-in, and on the first beat', (_name, over, bar, want) => {
    const tl = build(over as [number, number][] | undefined);
    const paused = pausePlayhead({ ...RUN, bpm: 120, speed: 1, seq: 1, on: true, from: 'x', songId: null } as PlayheadState, bar * 2_000 + 900, tl);
    expect(paused.bar).toBe(bar);
    const { playhead, startAt } = planResume({ from: 'x', state: paused, timeline: tl, countInBars: 1, style: 'down', now: 900_000 })!;
    expect(lit(pausedPosition(tl, paused))).toEqual(want);
    for (const ms of [-1_900, -1_000, -301, -280, -20, 0, 120, 500]) expect([ms, ...lit(playheadAt(tl, playhead, startAt + ms))]).toEqual([ms, ...want]);
    // Practice draws its paused place this way.
    expect(lit(playheadAt(tl, waitingPlayhead('s', 120, bar), 900_000))).toEqual(want);
  });

  it('from the top, the count-in is as it was: the line lights a touch before its beat', () => {
    const tl = build();
    const run = { ...RUN, bpm: 120, startAt: 10_000 } as PlayheadState;
    for (const ms of [-2_000, -301]) expect(playheadAt(tl, run, 10_000 + ms)).toMatchObject({ before: true, lineAt: 0 });
    expect(playheadAt(tl, run, 9_850).lineAt).toBeCloseTo(0.075);
  });
});

describe('paused while both are lit (Practice), then resumed', () => {
  it('goes on from the start of that bar: the two lines are lit together again, each with its chords', () => {
    const s = song([[0, 3]]);
    const tl = buildTimeline(s)!;
    // The second line starts on beat 5; paused on beat 6, in the bar that starts on beat 4.
    const before = play(s, [4, 5, 6, 7, 8]);
    expect(before.map((f) => [f.line, f.held])).toEqual([['0:0', null], ['0:1', '0:0'], ['0:1', '0:0'], ['0:1', '0:0'], ['0:2', null]]);
    expect(before[1].chords.length).toBeGreaterThan(0);
    const paused = pausePlayhead({ ...RUN, seq: 1, on: true, songId: 's', from: 'maya' } as PlayheadState, 6_000, tl);
    expect(paused).toMatchObject({ paused: true, bar: 1 });
    expect(pausedPosition(tl, paused)).toMatchObject({ bar: 1, line: 0 });
    const { playhead } = planResume({ from: 'maya', state: paused, timeline: tl, countInBars: 1, style: 'down', now: 50_000 })!;
    expect(playhead).toMatchObject({ on: true, bar: 1 });
    expect(play(s, [4, 5, 6, 7, 8], { ...playhead, startAt: 4_000 })).toEqual(before);
  });

  it('paused in a bar where both are already lit: both are on the paused screen, and on again from its first beat', () => {
    const s = song([[0, 8]], { lineTiming: timing([[0, 8]], [0, 5, 12, 16]) });
    const tl = buildTimeline(s)!;
    const paused = pausePlayhead({ ...RUN, seq: 1, on: true, songId: 's', from: 'maya' } as PlayheadState, 9_000, tl);
    expect(pausedPosition(tl, paused)).toMatchObject({ bar: 2, line: 1, held: 0 });
    const { playhead } = planResume({ from: 'maya', state: paused, timeline: tl, countInBars: 1, style: 'down', now: 50_000 })!;
    expect(play(s, [8, 11, 12], { ...playhead, startAt: 8_000 })).toEqual(play(s, [8, 11, 12]));
    expect(play(s, [8], { ...playhead, startAt: 8_000 })[0]).toMatchObject({ line: '0:1', held: '0:0' });
  });
});
