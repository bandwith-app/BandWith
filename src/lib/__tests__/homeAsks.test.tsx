/** The launch pop-up and Home's rows ask the same question once (2.0). */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_ROW_MS, askKeysOf, forgetHomeAsks, publishHomeAsks, useLaunchAsk, useOffHome, type HomeAsks } from '../homeAsks';
import type { TurnItem } from '../yourTurn';

const invite = { id: 'n1', type: 'event_invite', band_id: 'b1', data: { event_id: 'e1', band_id: 'b1' } };
const home = (keys: string[], more: Partial<HomeAsks> = {}): HomeAsks => ({ bandId: 'b1', settled: true, keys: new Set(keys), ...more });
const run = (n: typeof invite | null) => {
  const onHome = vi.fn();
  const onPopUp = vi.fn();
  renderHook(() => useLaunchAsk(n, onHome, onPopUp));
  return { onHome, onPopUp };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => { act(() => forgetHomeAsks()); vi.useRealTimers(); });

describe('the question found at launch', () => {
  it('already on a row of Home: no pop-up', () => {
    publishHomeAsks(home(['event:e1']));
    const r = run(invite);
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS * 2); });
    expect(r.onHome).toHaveBeenCalledWith(invite);
    expect(r.onPopUp).not.toHaveBeenCalled();
  });
  it('Home still reading: it waits, and the row that comes takes it', () => {
    publishHomeAsks(home([], { settled: false }));
    const r = run(invite);
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS * 3); });
    expect(r.onPopUp).not.toHaveBeenCalled();
    act(() => publishHomeAsks(home(['event:e1'])));
    expect(r.onHome).toHaveBeenCalledTimes(1);
    expect(r.onPopUp).not.toHaveBeenCalled();
  });
  it('another page is open: the pop-up asks', () => {
    const r = run(invite);
    expect(r.onPopUp).toHaveBeenCalledWith(invite);
  });

  // Walk L6: Home had not said its rows yet when the person went to Chat.
  it('Home left before its dates were read: waited for, no pop-up over the next page', () => {
    act(() => publishHomeAsks(home([], { settled: false })));
    act(() => publishHomeAsks(null));
    const r = run(invite);
    act(() => void vi.advanceTimersByTime(HOME_ROW_MS * 2));
    expect(r.onPopUp).not.toHaveBeenCalled();
    act(() => publishHomeAsks(home(['event:e1'])));
    expect(r.onHome).toHaveBeenCalledWith(invite);
    expect(r.onPopUp).not.toHaveBeenCalled();
  });

  it('Home left with the question listed: no pop-up', () => {
    act(() => publishHomeAsks(home(['event:e1'])));
    act(() => publishHomeAsks(null));
    const r = run(invite);
    expect(r.onPopUp).not.toHaveBeenCalled();
    expect(r.onHome).toHaveBeenCalledWith(invite);
  });
  it('another band’s question has its row here too, a moment later: no pop-up (2.0)', () => {
    publishHomeAsks(home(['event:e9'], { bandId: 'b2' }));
    const r = run(invite);
    expect(r.onPopUp).not.toHaveBeenCalled();
    act(() => publishHomeAsks(home(['event:e9', 'event:e1'], { bandId: 'b2' })));
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS * 2); });
    expect(r.onHome).toHaveBeenCalledTimes(1);
    expect(r.onPopUp).not.toHaveBeenCalled();
  });
  it('another band’s with no row to come (a rehearsal idea to look at): the pop-up asks', () => {
    publishHomeAsks(home([], { bandId: 'b2' }));
    const r = run(invite);
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS); });
    expect(r.onPopUp).toHaveBeenCalledTimes(1);
  });
  it('the bands are still being read (just joined, just opened): it waits for Home (2.0)', () => {
    publishHomeAsks(home([], { bandId: null, settled: false }));
    const r = run(invite);
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS * 2); });
    expect(r.onPopUp).not.toHaveBeenCalled();
    act(() => publishHomeAsks(home(['event:e1'])));
    expect(r.onHome).toHaveBeenCalledTimes(1);
  });
  it('this band’s, and no row comes for it: the pop-up asks', () => {
    publishHomeAsks(home(['event:e9']));
    const r = run(invite);
    expect(r.onPopUp).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS); });
    expect(r.onPopUp).toHaveBeenCalledTimes(1);
  });
  it('the rows’ questions: gigs, a residency for all its nights, possible dates, polls', () => {
    const items = [
      { kind: 'rsvp', id: 'a', event: { id: 'e1', seriesId: 's1' } },
      { kind: 'hold', id: 'b', eventId: 'e2' },
      { kind: 'vote', id: 'c', pollId: 'p1' },
      { kind: 'payout', id: 'd', eventId: 'e3' },
      { kind: 'quote', id: 'f', quoteId: 'q1', turn: { step: 'gig' } },
      { kind: 'quote', id: 'g', quoteId: 'q2', turn: { step: 'reply' } },
    ] as unknown as TurnItem[];
    expect([...askKeysOf(items)]).toEqual(['event:e1', 'series:s1', 'event:e2', 'poll:p1', 'quote:q1']);
  });
});

describe('the money card at launch', () => {
  const accepted = { id: 'm1', type: 'quote_accepted', band_id: 'b1', data: { quote_id: 'q1', band_id: 'b1' } };
  const card = (items: Array<typeof accepted>) => {
    const onHome = vi.fn();
    return { onHome, view: renderHook(() => useOffHome(items, onHome)) };
  };
  it('an accepted quote Home already asks to turn into a gig: no card, and none later', () => {
    publishHomeAsks(home(['quote:q1']));
    const { view, onHome } = card([accepted]);
    expect(view.result.current).toEqual([]);
    expect(onHome).toHaveBeenCalledWith(['m1']);
  });
  it('Home still reading: the card waits for the row', () => {
    publishHomeAsks(home([], { settled: false }));
    const { view, onHome } = card([accepted]);
    expect(view.result.current).toEqual([]);
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS * 2); });
    expect(view.result.current).toEqual([]);
    act(() => publishHomeAsks(home(['quote:q1'])));
    expect(onHome).toHaveBeenCalledWith(['m1']);
  });
  it('no row comes for it (its gig is made, another band’s): the card says it', () => {
    publishHomeAsks(home([]));
    const { view } = card([accepted]);
    expect(view.result.current).toEqual([]);
    act(() => { vi.advanceTimersByTime(HOME_ROW_MS); });
    expect(view.result.current).toEqual([accepted]);
    act(() => publishHomeAsks(home([], { bandId: 'b2' })));
    expect(view.result.current).toEqual([accepted]);
  });
});
