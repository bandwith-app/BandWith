/**
 * 366: a set's own name, and the Spares. The setlist stops before the Spares
 * (Next, the pedal, Play setlist); from a spare, Next goes back to where it was.
 */
import { describe, expect, it } from 'vitest';
import { inSetCount, liveNumber, marksBySlot, stepOver } from '../stageLive';
import { liveHeads, setlistLine } from '../setlistAware';
import { setlistPreview } from '../setlistPreview';
import { setlistShown } from '../setlistSeconds';
import { practiceNeighbour, type PracticeSession } from '../practiceSession';

const t = (key: string, vars?: Record<string, string | number>) => key.replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k]));

const night = () => [
  { id: 'a', title: 'Paper Boats', setNumber: 1, setName: 'Warm-up' },
  { id: 'b', title: 'Harbor Lights', setNumber: 1, setName: 'Warm-up' },
  { id: 'c', title: 'Lantern Street', setNumber: 2 },
  { id: 'x', title: 'Late Bus Home', setNumber: 3, spare: true },
  { id: 'y', title: 'Blue Door', setNumber: 3, spare: true },
];
const none = new Set<string>();

describe('Live stops before the Spares', () => {
  it('Next on the last song of the setlist stays there', () => {
    expect(stepOver(night(), 2, 1, none)).toBe(2);
    expect(stepOver(night(), 1, 1, none)).toBe(2);
    expect(stepOver(night(), 0, 9, none)).toBe(2);
  });

  it('from a spare, Next goes back to the song it was left from, else to the last one', () => {
    const songs = night().map((s) => (s.id === 'b' ? { ...s, back: true } : s));
    expect(stepOver(songs, 3, 1, none)).toBe(1);
    expect(stepOver(songs, 4, -1, none)).toBe(1);
    expect(stepOver(night(), 4, 1, none)).toBe(2);
  });

  it('says no next on the last song, counts only the setlist, and names what a spare goes back to', () => {
    expect(setlistLine(night(), 2)).toMatchObject({ position: 3, total: 3, next: null, ends: null });
    expect(setlistLine(night(), 1)).toMatchObject({ total: 3, next: { index: 2 }, ends: 1 });
    expect(setlistLine(night(), 3)).toMatchObject({ spare: true, next: { index: 2, title: 'Lantern Street' }, ends: null });
    expect(inSetCount(night())).toBe(3);
    expect(liveNumber(night()[3], 3)).toBe('+');
    expect(liveNumber(night()[0], 0)).toBe('01');
  });

  it('heads the list with the sets’ names, Spares last', () => {
    expect(liveHeads(night(), t)).toEqual(['Warm-up', undefined, 'Set 2', 'Spares']);
    // One set with no name and no spares: no head, as before.
    expect(liveHeads([{ setNumber: 1 }, { setNumber: 1 }], t)).toEqual([]);
  });

  it('a song moved across the break takes the place’s set: a spare played in the set is a song of it, and back', () => {
    const [a, b, c, x, y] = night();
    const moved = marksBySlot([a, x, b, c, y]);
    expect(moved.map((s) => [s.id, s.setNumber, s.setName, !!s.spare])).toEqual([
      ['a', 1, 'Warm-up', false], ['x', 1, 'Warm-up', false], ['b', 2, undefined, false], ['c', 3, undefined, true], ['y', 3, undefined, true],
    ]);
  });
});

describe('Play setlist stops before the Spares', () => {
  const songs = night().map((s) => ({ id: s.id, title: s.title, audio_url: `${s.id}.mp3`, ...(s.spare ? { spare: true } : {}) }));
  const at = (index: number, from?: number): PracticeSession => ({ songs, index, name: 'Friday', ...(from === undefined ? {} : { from }) });

  it('has nothing after the last song', () => {
    expect(practiceNeighbour(at(2), 1)).toBeNull();
    expect(practiceNeighbour(at(2), -1)).toBe(1);
  });

  it('goes back from a spare to where the setlist was', () => {
    expect(practiceNeighbour(at(3, 0), 1)).toBe(0);
    expect(practiceNeighbour(at(4, 1), -1)).toBe(1);
    expect(practiceNeighbour(at(3), 1)).toBe(2);
  });
});

describe('the gig page’s preview', () => {
  it('keeps the names, and puts the Spares last', () => {
    const p = setlistPreview(night());
    expect(p.sets.map((s) => [s.name ?? null, !!s.spare, s.count])).toEqual([['Warm-up', false, 2], [null, false, 1], [null, true, 2]]);
    expect(p.many).toBe(true);
  });
});


describe('the list of setlists', () => {
  it('counts and times the setlist without its Spares, as its page does', () => {
    const rows = night().map((s, i) => ({ id: s.id, setlist_id: 'sl', song_id: s.id, position: i + 1, set_number: s.setNumber, spare: s.spare }));
    const songs = new Map(rows.map((r) => [r.song_id, { duration_seconds: 100 }]));
    expect(setlistShown({ rows, lengths: {} } as never, songs)).toEqual({ count: 3, seconds: 300 });
  });
});
