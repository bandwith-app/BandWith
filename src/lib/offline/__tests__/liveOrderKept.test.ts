import { beforeEach, describe, expect, it } from 'vitest';
import { queueLiveOp } from '@/lib/liveOutbox';
import { waitingLiveOrder, withWaitingOrder } from '../liveOrderKept';

const row = (id: string, position: number, set_number = 1) => ({ id, setlist_id: 'sl', song_id: `s-${id}`, position, set_number });
const song = (id: string, setNumber = 1) => ({ id, songId: `s-${id}`, setNumber, title: id });

describe('an order made in Live that waits for signal', () => {
  beforeEach(() => localStorage.clear());

  it('is read back for its own setlist and person only', () => {
    queueLiveOp('me', { kind: 'order', setlistId: 'sl', rows: [row('b', 1), row('a', 2)], before: [] });
    expect(waitingLiveOrder('me', 'sl')?.rows.map((r) => r.id)).toEqual(['b', 'a']);
    expect(waitingLiveOrder('me', 'other')).toBeNull();
    expect(waitingLiveOrder('you', 'sl')).toBeNull();
    expect(waitingLiveOrder(undefined, 'sl')).toBeNull();
  });

  it('puts the songs in it, each with all it has and in the set it was moved to', () => {
    queueLiveOp('me', { kind: 'order', setlistId: 'sl', rows: [row('c', 1), row('a', 2), row('b', 3, 2)], before: [] });
    const out = withWaitingOrder([song('a'), song('b'), song('c', 2)], waitingLiveOrder('me', 'sl'));
    expect(out).toEqual([{ ...song('c'), setNumber: 1 }, song('a'), { ...song('b'), setNumber: 2 }]);
  });

  it('a song added since stays at the end of its set, one taken out stays out', () => {
    queueLiveOp('me', { kind: 'order', setlistId: 'sl', rows: [row('b', 1), row('gone', 2), row('a', 3), row('z', 4, 2)], before: [] });
    const out = withWaitingOrder([song('a'), song('b'), song('new'), song('z', 2)], waitingLiveOrder('me', 'sl'));
    expect(out.map((s) => s.id)).toEqual(['b', 'a', 'new', 'z']);
  });

  it('nothing waits: the same songs', () => {
    const shown = [song('a')];
    expect(withWaitingOrder(shown, null)).toBe(shown);
  });
});
