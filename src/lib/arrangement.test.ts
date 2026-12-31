import { describe, expect, it } from 'vitest';
import type { SongChart } from './ireal';
import { buildTimeline } from './playhead';
import { followContext, posForLine } from './followTempo';
import {
  arrangementOf,
  arrangementOrder,
  arrangementWords,
  liveArrangement,
  parseArrangement,
  resolveArrangement,
  sectionStep,
  trackArrangementFor,
  trackArrangementOf,
  ARRANGEMENT_MAX,
} from './arrangement';
import { audioKey } from './tempoMap';
import { lyricsHash } from './lineTiming';

const chart = (sections: [string, string[]][]): SongChart => ({
  v: 1,
  source: 'ireal',
  title: 'Hudson Line',
  time: '4/4',
  sections: sections.map(([label, chords]) => ({ label, bars: chords.map((c) => ({ chords: [c] })) })),
});
// Verse 2 bars, Chorus 2 bars, Verse 2, Chorus 2, Solo 2, Chorus 2 → 12 bars, 6 sections.
const VCVCSC = chart([
  ['Verse', ['C', 'F']],
  ['Chorus', ['G', 'Am']],
  ['Verse', ['C', 'F']],
  ['Chorus', ['G', 'Am']],
  ['Solo', ['Dm', 'E']],
  ['Chorus', ['G', 'C']],
]);

const LYRICS = '[Verse]\nRiver up the line\nLights along the shore\n\n[Chorus]\nHudson, carry me\nHome\n\n[Verse 2]\nMorning on the train\nCoffee in the cold\n\n[Chorus]\nHudson, carry me\nHome';

describe('arrangement: parse (plan S3)', () => {
  it('keeps the order of the played-out sections, each with its label', () => {
    expect(parseArrangement({ v: 1, order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] })).toEqual({
      v: 1,
      order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }],
    });
  });

  it('"full": the chart as written (a gig override back to the long version)', () => {
    expect(parseArrangement({ v: 1, full: true })).toEqual({ v: 1, full: true });
  });

  it('drops bad entries; nothing left is no arrangement', () => {
    expect(parseArrangement({ v: 1, order: [{ at: -1 }, { at: 'x' }, { at: 2.5 }, { at: 3, label: 7 }] })).toEqual({ v: 1, order: [{ at: 3, label: null }] });
    expect(parseArrangement({ v: 1, order: [] })).toBeNull();
    expect(parseArrangement({ v: 2, order: [{ at: 0 }] })).toBeNull();
    expect(parseArrangement(null)).toBeNull();
    expect(parseArrangement('V C V')).toBeNull();
  });

  it(`at most ${ARRANGEMENT_MAX} sections`, () => {
    const many = Array.from({ length: ARRANGEMENT_MAX + 10 }, (_, i) => ({ at: i % 3, label: 'A' }));
    expect((parseArrangement({ v: 1, order: many }) as { order: unknown[] } | null)?.order).toHaveLength(ARRANGEMENT_MAX);
  });
});

describe('arrangement: the gig overrides the song (plan S3, "short version tonight")', () => {
  const song = { v: 1, order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };
  const gig = { v: 1, order: [{ at: 1, label: 'Chorus' }] };
  it('the gig\'s arrangement wins as a whole', () => {
    expect(resolveArrangement(song, gig)).toEqual(gig);
  });
  it('none for the gig: the song\'s', () => {
    expect(resolveArrangement(song, null)).toEqual(song);
  });
  it('the gig says "full": the chart as written, whatever the song says', () => {
    expect(resolveArrangement(song, { v: 1, full: true })).toBeNull();
  });
  it('a song played with a backing track: the recording\'s order, always', () => {
    expect(resolveArrangement(song, gig, { backingTrack: true })).toBeNull();
  });
});

describe('arrangement: matched to the chart as it is now', () => {
  const sections = buildTimeline({ chart: VCVCSC })!.sections;
  it('by index while the label still matches', () => {
    expect(arrangementOrder({ v: 1, order: [{ at: 4, label: 'Solo' }, { at: 5, label: 'Chorus' }] }, sections)).toEqual([4, 5]);
  });
  it('the chart changed: the same label, nearest the old place', () => {
    expect(arrangementOrder({ v: 1, order: [{ at: 2, label: 'Solo' }] }, sections)).toEqual([4]);
  });
  it('a section that is gone is left out; none left: the chart as written', () => {
    expect(arrangementOrder({ v: 1, order: [{ at: 9, label: 'Bridge' }, { at: 0, label: 'Verse' }] }, sections)).toEqual([0]);
    expect(arrangementOrder({ v: 1, order: [{ at: 9, label: 'Bridge' }] }, sections)).toBeNull();
  });
  it('"Verse 1" written once as "Verse", with a repeat: the same place still plays it', () => {
    expect(arrangementOrder({ v: 1, order: [{ at: 0, label: 'Verse 1' }, { at: 2, label: 'Verse 2' }, { at: 1, label: 'Solo 1' }] }, sections)).toEqual([0, 2]);
  });
  it('the order as written is no arrangement', () => {
    expect(arrangementOrder({ v: 1, order: sections.map((s, i) => ({ at: i, label: s.label })) }, sections)).toBeNull();
  });
});

describe('the timeline follows the arrangement (plan S3)', () => {
  it('a short version: Verse Chorus Solo Chorus, the bars in that order', () => {
    const tl = buildTimeline({ chart: VCVCSC, arrangement: { v: 1, order: [0, 1, 4, 5].map((at) => ({ at, label: null })) } })!;
    expect(tl.bars.map((b) => b.chords?.[0])).toEqual(['C', 'F', 'G', 'Am', 'Dm', 'E', 'G', 'C']);
    expect(tl.sections.map((s) => [s.label, s.start, s.length])).toEqual([
      ['Verse', 0, 2],
      ['Chorus', 2, 2],
      ['Solo', 4, 2],
      ['Chorus', 6, 2],
    ]);
    // The chart cell lit is still the one drawn (section 4 = Solo on the chart).
    expect(tl.bars[4]).toMatchObject({ section: 4, bar: 0 });
  });

  it('a section played twice in a row: an extra chorus at the end', () => {
    const tl = buildTimeline({ chart: VCVCSC, arrangement: { v: 1, order: [0, 1, 5, 5].map((at) => ({ at, label: null })) } })!;
    expect(tl.sections.map((s) => s.label)).toEqual(['Verse', 'Chorus', 'Chorus', 'Chorus']);
    expect(tl.bars).toHaveLength(8);
  });

  it('lyrics go with their section: a dropped verse\'s lines are not sung, the chorus\'s are', () => {
    const tl = buildTimeline({ chart: VCVCSC, lyrics: LYRICS, arrangement: { v: 1, order: [0, 1, 3].map((at) => ({ at, label: null })) } })!;
    // Verse 1 (lines 0, 1) in bars 0–2, Chorus (2, 3) in 2–4, Verse 2 (4, 5) gone, Chorus again at 4–6.
    expect(tl.cues.map((c) => c.line)).toEqual([0, 1, 2, 3, 6, 7]);
    expect(tl.cues.every((c) => c.at >= 0 && c.at < 6)).toBe(true);
    const ctx = followContext(tl, LYRICS);
    // Verse 2's lines belong to no section now; a long-press on one syncs nobody.
    expect(ctx.ownLines.flat()).not.toContain(4);
    expect(posForLine(ctx, '2:0', 0)).toBeNull();
  });

  it('lyrics only (no chart): the sections in the arrangement\'s order, each with its own lines', () => {
    const tl = buildTimeline({ lyrics: LYRICS, arrangement: { v: 1, order: [1, 0, 1].map((at) => ({ at, label: null })) } })!;
    expect(tl.source).toBe('lyrics');
    expect(tl.sections.map((s) => s.label)).toEqual(['Chorus', 'Verse', 'Chorus']);
    const ctx = followContext(tl, LYRICS);
    // The lyric section shown with each one (not read again from the lyrics' order).
    expect(ctx.lyricOf).toEqual([1, 0, 1]);
  });

  it('no arrangement, or "full": as before', () => {
    const plain = buildTimeline({ chart: VCVCSC, lyrics: LYRICS })!;
    expect(buildTimeline({ chart: VCVCSC, lyrics: LYRICS, arrangement: { v: 1, full: true } })).toEqual(plain);
    expect(buildTimeline({ chart: VCVCSC, lyrics: LYRICS, arrangement: null })).toEqual(plain);
  });
});

describe('arrangement words', () => {
  it('"Verse · Chorus · Solo · Chorus" for the sheet and the setlist', () => {
    const sections = buildTimeline({ chart: VCVCSC })!.sections;
    expect(arrangementWords([0, 1, 4, 5], sections, (k) => k)).toBe('Verse · Chorus · Solo · Chorus');
    // In the words of the song page; a name the band made up stays as typed.
    const de: Record<string, string> = { Verse: 'Strophe', Chorus: 'Refrain' };
    const own = [{ ...sections[0], label: 'Verse' }, { ...sections[1], label: 'Chorus' }, { ...sections[2], label: 'Montuno' }];
    expect(arrangementWords([0, 1, 2], own, (k) => de[k] ?? k)).toBe('Strophe · Refrain · Montuno');
  });
  it('builds a stored arrangement from an order', () => {
    const sections = buildTimeline({ chart: VCVCSC })!.sections;
    expect(arrangementOf([4, 5], sections)).toEqual({ v: 1, order: [{ at: 4, label: 'Solo' }, { at: 5, label: 'Chorus' }] });
    expect(arrangementOf([], sections)).toBeNull();
  });
});

describe('the pedal steps the section while the band plays (plan S3)', () => {
  const tl = buildTimeline({ chart: VCVCSC })!;
  it('next: the start of the next section', () => {
    expect(sectionStep(tl, 0.5, 1)).toBe(2);
    expect(sectionStep(tl, 3.9, 1)).toBe(4);
  });
  it('back, well into a section: its own start; at its start: the one before', () => {
    expect(sectionStep(tl, 5.5, -1)).toBe(4);
    expect(sectionStep(tl, 4.1, -1)).toBe(2);
  });
  it('none past the last section or before the first', () => {
    expect(sectionStep(tl, 11, 1)).toBeNull();
    expect(sectionStep(tl, 0.1, -1)).toBeNull();
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): the sections a cut track plays.
describe('the sections on the track (D4)', () => {
  const url = 'https://cdn.example.com/b1/cut.mp3';
  const sections = buildTimeline({ chart: VCVCSC })!.sections;
  const cut = { v: 1, audio: audioKey(url), order: [{ at: 1, label: 'Chorus' }, { at: 4, label: 'Solo' }, { at: 5, label: 'Chorus' }] };

  it('tied to the file it was marked on: another file, or a bad shape, has none', () => {
    expect(trackArrangementFor(cut, url)).toEqual({ v: 1, order: cut.order });
    expect(trackArrangementFor(cut, 'https://cdn.example.com/b1/other.mp3')).toBeNull();
    expect(trackArrangementFor(cut, null)).toBeNull();
    expect(trackArrangementFor({ v: 1, order: cut.order }, url)).toBeNull();
    expect(trackArrangementFor({ v: 1, audio: audioKey(url), full: true }, url)).toBeNull();
  });

  it('stored from an order: the file’s key and the labels as written; none picked: nothing', () => {
    expect(trackArrangementOf([1, 4, 5], sections, url)).toEqual(cut);
    expect(trackArrangementOf([], sections, url)).toBeNull();
  });

  it('played when the band has no order of its own, and always with a backing track; marked as the track’s', () => {
    const track = trackArrangementFor(cut, url);
    expect(resolveArrangement(null, null, { track })).toEqual({ v: 1, order: cut.order, track: true });
    const own = { v: 1, order: [{ at: 0, label: 'Verse' }] };
    expect(resolveArrangement(own, own, { backingTrack: true, track })).toEqual({ v: 1, order: cut.order, track: true });
    expect(resolveArrangement(own, null, { backingTrack: true })).toBeNull();
  });

  it('the band’s own order, or "as written" (tonight or every time), beats the track’s', () => {
    const track = trackArrangementFor(cut, url);
    const own = { v: 1, order: [{ at: 0, label: 'Verse' }] };
    expect(resolveArrangement(own, null, { track })).toEqual(own);
    expect(resolveArrangement(null, { v: 1, full: true }, { track })).toBeNull();
    expect(resolveArrangement({ v: 1, full: true }, null, { track })).toBeNull();
  });

  it('liveArrangement: what a Live song plays, and whether its track is a cut', () => {
    expect(liveArrangement({ audio: url, trackArrangement: cut })).toEqual({ arrangement: { v: 1, order: cut.order, track: true }, trackCut: true });
    expect(liveArrangement({ audio: 'https://cdn.example.com/b1/other.mp3', trackArrangement: cut })).toEqual({ arrangement: null, trackCut: false });
    expect(liveArrangement({ arrangement: { v: 1, order: [{ at: 0, label: 'Verse' }] } })).toEqual({ arrangement: { v: 1, order: [{ at: 0, label: 'Verse' }] }, trackCut: false });
  });
});

describe('the timeline on a cut track (D4)', () => {
  const url = 'https://cdn.example.com/b1/cut.mp3';
  const cut = { v: 1, audio: audioKey(url), order: [{ at: 1, label: 'Chorus' }, { at: 4, label: 'Solo' }, { at: 5, label: 'Chorus' }] };
  const song = { audio: url, trackArrangement: cut };

  it('the bars in the track’s order; not "arranged": the file plays and its tempo map applies', () => {
    // The cut file: 2 bars at 120 (4 s), then it slows to 60 for the rest.
    const tempoMap = { segments: [{ at: 0, bpm: 120 }, { at: 4_000, bpm: 60 }], firstDownbeatMs: 0 };
    const tl = buildTimeline({ chart: VCVCSC, bpm: 120, tempoMap, ...liveArrangement(song) })!;
    expect(tl.bars.map((b) => b.chords?.[0])).toEqual(['G', 'Am', 'Dm', 'E', 'G', 'C']);
    expect(tl.arranged).toBeUndefined();
    expect(tl.trackOrder).toBe(true);
    // The Solo (bar 3 of the cut) is where the file slows down.
    expect(tl.bars.map((b) => b.tempo ?? 1)).toEqual([1, 1, 0.5, 0.5, 0.5, 0.5]);
  });

  it('the band plays its own order, or as written, on a cut track: "arranged" (no file, no tempo map)', () => {
    const own = buildTimeline({ chart: VCVCSC, bpm: 120, ...liveArrangement({ ...song, arrangement: { v: 1, order: [{ at: 0, label: 'Verse' }] } }) })!;
    expect(own.arranged).toBe(true);
    const written = buildTimeline({ chart: VCVCSC, bpm: 120, ...liveArrangement({ ...song, setlistArrangement: { v: 1, full: true } }) })!;
    expect(written.arranged).toBe(true);
    expect(written.bars).toHaveLength(12);
  });

  it('lyrics only: the cut track’s length is spread over the sections it plays, not the whole song', () => {
    // 4 sections of 2 lines (4 bars each as written, 2 s a bar at 120); the track plays Verse + Chorus in 32 s = 16 bars.
    const cutLyrics = { v: 1, audio: audioKey(url), order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };
    const tl = buildTimeline({ lyrics: LYRICS, bpm: 120, durationSeconds: 32, ...liveArrangement({ audio: url, trackArrangement: cutLyrics }) })!;
    expect(tl.sections.map((s) => s.label)).toEqual(['Verse', 'Chorus']);
    expect(tl.bars).toHaveLength(16);
  });

  it('lines tapped on the whole track no longer fit a cut: the lines are estimated (bars per line still apply)', () => {
    const lines = LYRICS.split('\n').filter((l) => l.trim() && !l.startsWith('['));
    const tap = { v: 1, hash: lyricsHash(LYRICS), mode: 'tap', at: lines.map((_, i) => i * 4) };
    const cutLyrics = { v: 1, audio: audioKey(url), order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };
    expect(buildTimeline({ lyrics: LYRICS, bpm: 120, lineTiming: tap })!.timedLines).toBe(true);
    expect(buildTimeline({ lyrics: LYRICS, bpm: 120, lineTiming: tap, ...liveArrangement({ audio: url, trackArrangement: cutLyrics }) })!.timedLines).toBe(false);
    const bars = { ...tap, mode: 'bars', bars: lines.map(() => 2) };
    expect(buildTimeline({ lyrics: LYRICS, bpm: 120, lineTiming: bars, ...liveArrangement({ audio: url, trackArrangement: cutLyrics }) })!.timedLines).toBe(true);
  });
});
