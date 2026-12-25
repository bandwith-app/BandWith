/** The launch pop-up and Home's rows ask the same question once (2.0). */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_ROW_MS, askKeysOf, publishHomeAsks, useLaunchAsk, type HomeAsks } from '../homeAsks';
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
afterEach(() => { act(() => publishHomeAsks(null)); vi.useRealTimers(); });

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
  it('another band’s question has no row here: the pop-up asks at once', () => {
    publishHomeAsks(home(['event:e9'], { bandId: 'b2' }));
    expect(run(invite).onPopUp).toHaveBeenCalledTimes(1);
  });
  it('this band’s, but its row isn’t in sight ("2 more"): the pop-up asks', () => {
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
    ] as unknown as TurnItem[];
    expect([...askKeysOf(items)]).toEqual(['event:e1', 'series:s1', 'event:e2', 'poll:p1']);
  });
});
