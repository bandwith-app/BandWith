import { describe, expect, it } from 'vitest';
import type { SongChart } from './ireal';
import { buildTimeline } from './playhead';
import { followContext, posForLine } from './followTempo';
import {
  arrangementOf,
  arrangementOrder,
  arrangementWords,
  parseArrangement,
  resolveArrangement,
  sectionStep,
  ARRANGEMENT_MAX,
} from './arrangement';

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
    expect(arrangementWords([0, 1, 4, 5], sections)).toBe('Verse · Chorus · Solo · Chorus');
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
