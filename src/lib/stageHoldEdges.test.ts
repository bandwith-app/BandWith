// Codex review 12-13, A18 + A19: a held section (the leader's "hold") at its
// last beat: tap tempo must not end the hold for the band, and NEXT must show
// the chord the band really plays next (the hold's first one).
import { describe, it, expect } from 'vitest';
import { buildTimeline, playheadAt, startPlayhead, type PlayheadState } from './playhead';
import { nudgeTempo } from './syncTempo';
import { buildChordSync, chordFrame } from './chordSync';
import { followContext } from './followTempo';
import type { SongChart } from './ireal';

const chart = {
  title: 'Brooklyn Bridge',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['Am'] }, { chords: ['G'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }, { chords: ['F'] }, { chords: ['C'] }] },
  ],
} as unknown as SongChart;
const tl = buildTimeline({ chart, bpm: 120 })!;
const head = (over: Partial<PlayheadState> = {}): PlayheadState => ({ ...startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: 0 }), ...over });

describe('A18: tap tempo at the end of a held section', () => {
  it('the last tap rounds to the loop point: the hold goes on from its first bar', () => {
    const held = head({ hold: [0, 3] });
    expect(playheadAt(tl, held, 8_050).bar).toBe(0);
    const next = nudgeTempo(held, tl, 120, 7_900);
    expect(next.hold).toEqual([0, 3]);
    expect(next.bar).toBe(0);
    expect(playheadAt(tl, next, 8_050).bar).toBe(0);
    // Still looping a whole pass later.
    expect(playheadAt(tl, next, 16_050).bar).toBe(0);
  });

  it('a tap inside the hold keeps its bar, and without a hold the next bar is right', () => {
    const inside = nudgeTempo(head({ hold: [0, 3] }), tl, 120, 4_100);
    expect(inside.bar).toBe(2);
    const free = nudgeTempo(head(), tl, 120, 7_900);
    expect(free.bar).toBe(4);
    expect(free.hold ?? null).toBeNull();
  });
});

describe('A19: NEXT at the end of a held section', () => {
  const sync = buildChordSync(followContext(tl, null), chart, null)!;

  it('on the last beat of the hold, NEXT is the hold\'s first chord, lit as the loop comes round', () => {
    const held = head({ hold: [0, 3] });
    const pos = playheadAt(tl, held, 7_600);
    const f = chordFrame(sync.chart, sync, pos, { anticipation: 1, hold: held.hold });
    expect(f.now?.chord).toBe('G');
    expect(f.change?.chord).toBe('C');
    expect(f.next?.chord).toBe('C');
    expect(f.next?.beatsLeft).toBe(1);
    expect(f.anticipate).toBe(true);
    // The token to light is the verse's first chord.
    expect(f.next?.key).toBe(sync.chart[0].key);
    expect(playheadAt(tl, held, 8_050).bar).toBe(0);
  });

  it('without a hold (or outside it) NEXT is the chord after, as before', () => {
    const pos = playheadAt(tl, head(), 7_600);
    expect(chordFrame(sync.chart, sync, pos, { anticipation: 1 }).change?.chord).toBe('F');
    const later = playheadAt(tl, head({ bar: 4, hold: [0, 3] }), 100);
    expect(chordFrame(sync.chart, sync, later, { anticipation: 1, hold: [0, 3] }).change?.chord).toBe('G');
  });
});
