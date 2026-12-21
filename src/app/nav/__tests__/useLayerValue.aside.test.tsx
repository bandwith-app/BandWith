/**
 * 12-20 case 6, review H3: gig → its chat → tapping the gig strip. The gig
 * is kept aside of the chat; asking for it again goes back to it (on one
 * pane the chat closed and the gig shown), never a silent no-op.
 */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useNavStore, useLayerValue } from '../useNav';
import { topOf } from '../navModel';

type Ev = { id: string; v?: number };

function setup() {
  return renderHook(() => {
    const nav = useNavStore('Events');
    const [event, setEvent] = useLayerValue<Ev>(nav, 'event', { same: (a, b) => a.id === b.id, from: () => 'detail' });
    const [chat, setChat] = useLayerValue<string>(nav, 'chat', { from: (p) => (p.detail ? 'detail' : 'list') });
    return { nav, event, setEvent, chat, setChat };
  });
}

describe('a page kept aside, asked for again', () => {
  it('goes back to it: the chat opened from it closes', () => {
    const { result } = setup();
    act(() => result.current.setEvent({ id: 'g1' }));
    act(() => result.current.setChat('c1'));
    const top = () => topOf(result.current.nav.now());
    expect(top().detail?.id).toBe('chat');
    expect(top().aside?.id).toBe('event');
    act(() => result.current.setEvent({ id: 'g1', v: 2 }));
    expect(top().detail?.id).toBe('event');
    expect((top().detail?.arg as Ev).v).toBe(2);
    expect(result.current.chat).toBeNull();
  });

  it('new data of the page in front stays an update', () => {
    const { result } = setup();
    act(() => result.current.setEvent({ id: 'g1' }));
    const depth = result.current.nav.now().stack.length;
    act(() => result.current.setEvent({ id: 'g1', v: 3 }));
    expect(result.current.nav.now().stack.length).toBe(depth);
    expect((result.current.event as Ev).v).toBe(3);
  });
});
