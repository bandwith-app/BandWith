import { describe, expect, it } from 'vitest';
import { cueLength, firstChordOf, isMyCue, parseStartCue, playedCue, resolveStartCue, setlistLine, showUpNext, UP_NEXT_BARS } from './setlistAware';
import { buildTimeline, type PlayheadPosition } from './playhead';
import type { SongChart } from './ireal';

const bars = (chords: string[][]) => chords.map((c) => ({ chords: c }));
const chartOf = (sections: { label: string; bars: string[][] }[]): SongChart => ({
  v: 1,
  source: 'ireal',
  title: 'Test',
  time: '4/4',
  sections: sections.map((x) => ({ label: x.label, bars: bars(x.bars) })),
});

describe('start cue (plan L5)', () => {
  it('keeps only clean fields; nothing in it is null', () => {
    expect(parseStartCue(null)).toBeNull();
    expect(parseStartCue([])).toBeNull();
    expect(parseStartCue({ how: 'juggling', bars: -1, note: '   ' })).toBeNull();
    expect(
      parseStartCue({ who: { instrument: ' Drums ', userId: '' }, how: 'drum_fill', first: 'Em7', bars: 1, beats: 2, note: 'wait  for the nod', extra: 1 }),
    ).toEqual({ who: { instrument: 'Drums' }, how: 'drum_fill', first: 'Em7', bars: 1, beats: 2, note: 'wait for the nod' });
    expect(parseStartCue({ note: 'x'.repeat(500) })?.note).toHaveLength(140);
    expect(parseStartCue({ bars: 1.5 })).toBeNull();
  });

  it('the setlist overrides per field; a null there clears the song’s', () => {
    const song = { who: { instrument: 'Drums' }, how: 'drum_fill', bars: 1, note: 'loud' };
    expect(resolveStartCue(song, null)).toEqual(song);
    expect(resolveStartCue(song, { who: { userId: 'u-2' }, how: 'chord' })).toEqual({ who: { userId: 'u-2' }, how: 'chord', bars: 1, note: 'loud' });
    expect(resolveStartCue(song, { note: null, bars: null })).toEqual({ who: { instrument: 'Drums' }, how: 'drum_fill' });
    expect(resolveStartCue(null, { how: 'pad' })).toEqual({ how: 'pad' });
    expect(resolveStartCue({ how: 'pad' }, { how: null })).toBeNull();
    // A bad override value leaves the song's field alone.
    expect(resolveStartCue(song, { how: 'juggling' })?.how).toBe('drum_fill');
  });

  it('names me by account, or by the instrument I play', () => {
    expect(isMyCue({ who: { userId: 'u-1' } }, { userId: 'u-1' })).toBe(true);
    expect(isMyCue({ who: { userId: 'u-1' } }, { userId: 'u-2', instrument: 'Drums' })).toBe(false);
    expect(isMyCue({ who: { instrument: 'Drums' } }, { instrument: 'drums, percussion' })).toBe(true);
    expect(isMyCue({ who: { instrument: 'Drums' } }, { instrument: 'Bass' })).toBe(false);
    expect(isMyCue({ how: 'track' }, { userId: 'u-1' })).toBe(false);
    expect(isMyCue(null, { userId: 'u-1' })).toBe(false);
  });

  it('how long the starter plays alone', () => {
    expect(cueLength({ bars: 1 })).toEqual({ bars: 1, beats: 0 });
    expect(cueLength({ beats: 2 })).toEqual({ bars: 0, beats: 2 });
    expect(cueLength({ bars: 0, beats: 0 })).toBeNull();
    expect(cueLength({ how: 'track' })).toBeNull();
  });

  it('prefills the first chord from the chart', () => {
    const chart = chartOf([{ label: 'A', bars: [['%'], ['Em7', 'A7'], ['Dm7', 'G7']] }]);
    const tl = buildTimeline({ chart, bpm: 100 });
    expect(firstChordOf(tl)).toBe('Em7');
    expect(firstChordOf(null)).toBeUndefined();
  });
});

describe('the cue as this setlist plays it (330)', () => {
  const at = (first: string, key?: string, ownKey?: string, mine = 0) => playedCue({ key, ownKey, startCue: { how: 'chord', first } }, mine)?.first;

  it('follows the setlist’s key, then mine, whoever wrote it', () => {
    expect(at('C', 'D', 'C')).toBe('D');
    expect(at('C', 'D', 'C', 2)).toBe('E');
    expect(at('C', 'C')).toBe('C');
    expect(at('C', 'C', undefined, -1)).toBe('B');
    expect(playedCue({ key: 'D', ownKey: 'C', startCue: { first: 'F' }, setlistStartCue: { first: 'C' } })).toEqual({ first: 'D' });
  });

  it('spells it as the song’s chords are spelled, and leaves words alone', () => {
    // E +2 is F♯: its fourth is written B, its major sixth C♯m → D♯m.
    expect(at('C#m', 'F#', 'E')).toBe('D#m');
    expect(at('C#m', 'Eb', 'E')).toBe('Cm');
    expect(at('low drone', 'D', 'C')).toBe('low drone');
    expect(at('Am then C', 'D', 'C')).toBe('Bm then D');
  });

  it.each([
    ['E, G', 'F#, A'],
    ['E,G', 'F#,A'],
    ['Em7;C/G,D', 'F#m7;D/A,E'],
    ['E-G-A', 'F#-A-B'],
    ['E–G', 'F#–A'],
    ['(E) | G', '(F#) | A'],
    ['E|G.', 'F#|A.'],
    ['riff:E,Bb', 'riff:F#,C'],
    ['C(add9),G', 'D(add9),A'],
    ['E → G', 'F# → A'],
    ['E-Bow', 'E-Bow'],
    ['Fill, Drums', 'Fill, Drums'],
    ['D.C.', 'D.C.'],
    ['D.S. al coda', 'D.S. al coda'],
    ['(D.C. Fine), G', '(D.C. Fine), A'],
    ['N.C. then E', 'N.C. then F#'],
    ['intro:D.C.', 'intro:D.C.'],
    ['intro:D.C.,G', 'intro:D.C.,A'],
    ['A.J., then D.', 'A.J., then E.'],
    ['On E. Then G.', 'On F#. Then A.'],
  ])('every chord moves, whatever is between them: %s', (written, played) => {
    // G → A: up a tone, sharps.
    expect(at(written, 'A', 'G')).toBe(played);
  });

  it('no cue, no chord: as it is', () => {
    expect(playedCue({ key: 'D', ownKey: 'C' })).toBeNull();
    expect(playedCue({ key: 'D', ownKey: 'C', startCue: { how: 'pad' } })).toEqual({ how: 'pad' });
  });
});

describe('setlist line (plan L5)', () => {
  const songs = [
    { id: 'a', title: 'Superstition' },
    { id: 'b', title: 'Valerie' },
    { id: 'c', title: 'Uptown Funk' },
    { id: 'd', title: 'September' },
  ];

  it('"2/4 Valerie · Next: Uptown Funk"', () => {
    expect(setlistLine(songs, 1)).toEqual({ position: 2, total: 4, title: 'Valerie', next: { index: 2, title: 'Uptown Funk' }, struck: false, ends: null });
    expect(setlistLine(songs, 3)?.next).toBeNull();
    expect(setlistLine(songs, 9)).toBeNull();
  });

  // Second walk, 2-E E2: the leader read 03/11 and the member 02/10 on the same song.
  it('struck songs are skipped, and keep their number: the one on the saved setlist, its PDF and every other screen', () => {
    const struck = new Set(['c']);
    expect(setlistLine(songs, 1, struck)).toEqual({ position: 2, total: 4, title: 'Valerie', next: { index: 3, title: 'September' }, struck: false, ends: null });
    expect(setlistLine(songs, 3, struck)?.position).toBe(4);
    expect(setlistLine(songs, 2, struck)?.struck).toBe(true);
  });
});

describe('Up next card (plan L5)', () => {
  const pos = (over: Partial<PlayheadPosition>): PlayheadPosition => ({
    bar: 0, phase: 0, beat: 0, before: false, waiting: false, done: false, section: 0, next: 1, barsToNext: 4, line: 0, ...over,
  });
  const lyrics = '[Verse]\nOne\nTwo\n[Chorus]\nThree\nFour';
  const chart = chartOf([
    { label: 'A', bars: Array.from({ length: 8 }, () => ['C']) },
    { label: 'B', bars: [...Array.from({ length: 8 }, () => ['F']), ['G'], ['G'], ['G'], ['G']] },
  ]);

  it('shows in the last section, or in the last 8 bars, and when the song is over', () => {
    const tl = buildTimeline({ chart, bpm: 120 })!;
    expect(tl.bars.length).toBe(20);
    expect(showUpNext(tl, pos({ bar: 2, next: 1 }))).toBe(false);
    expect(showUpNext(tl, pos({ bar: 9, section: 1, next: null }))).toBe(true);
    expect(showUpNext(tl, pos({ bar: 20 - UP_NEXT_BARS, next: 5 }))).toBe(true);
    expect(showUpNext(tl, pos({ done: true }))).toBe(true);
  });

  it('never during the count-in, nor with nothing to follow', () => {
    const tl = buildTimeline({ lyrics, bpm: 100 });
    expect(showUpNext(tl, pos({ before: true, next: null }))).toBe(false);
    expect(showUpNext(null, pos({}))).toBe(false);
  });
});
