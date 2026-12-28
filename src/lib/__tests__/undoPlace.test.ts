import { describe, expect, it } from 'vitest';
import { moved, placeBack, placeLeft } from '../undoPlace';
import { buildTimeline, startPlayhead } from '../playhead';

const timeline = buildTimeline({ bpm: 120, chart: { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'A', bars: Array.from({ length: 4 }, () => ({ chords: ['C'] })) }] } })!;
const head = (startAt: number, bar = 0) => startPlayhead({ from: 'me', songId: 'r1', bpm: 120, startAt, bar });
const left = (over: Partial<Parameters<typeof placeLeft>[0]> = {}) => placeLeft({ row: 'r1', head: head(1_000), mine: true, counting: false, timeline, now: 3_000, ...over });

describe('what the band leaves when the leader changes song', () => {
  it('playing on this phone’s clock: the same playhead comes back, until the song is over', () => {
    const one = head(1_000);
    expect(placeBack(left({ head: one }), 4_000)).toEqual(one);
    // Four bars of 2 s: over at 9 s.
    expect(placeBack(left(), 9_500)).toBeNull();
    expect(left({ now: 9_500 })).toEqual({ kind: 'still' });
  });
  it('started by another phone, or counted in: not certain, nothing plays by itself', () => {
    expect(left({ mine: false })).toEqual({ kind: 'lost' });
    expect(left({ counting: true, now: 500 })).toEqual({ kind: 'lost' });
    expect(left({ head: null, counting: true })).toEqual({ kind: 'lost' });
    expect(placeBack({ kind: 'lost' }, 0)).toBeNull();
  });
  it('a Resume being counted in: back paused, at its bar', () => {
    expect(placeBack(left({ head: head(1_000, 2), counting: true, now: 500 }), 600)).toMatchObject({ on: false, paused: true, bar: 2 });
  });
  it('another song’s playhead is not this song’s', () => {
    expect(left({ row: 'r2' })).toEqual({ kind: 'still' });
  });
  it('back by hand to the song that was playing: that move is undone as any other', () => {
    const first = moved(null, { from: 0, to: 1, row: 'r1', left: left() }, 0);
    expect(moved(first, { from: 1, to: 2, row: 'r2', left: { kind: 'still' } }, 100)).toMatchObject({ from: 0, to: 2, row: 'r1' });
    expect(moved(first, { from: 1, to: 0, row: 'r2', left: { kind: 'still' } }, 100)).toMatchObject({ from: 1, to: 0, row: 'r2' });
    // Too late to be the same mistake.
    expect(moved(first, { from: 1, to: 2, row: 'r2', left: { kind: 'still' } }, 5_000)).toMatchObject({ from: 1, to: 2 });
  });
});
