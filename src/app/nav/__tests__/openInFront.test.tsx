import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HUB_IDS } from '../navModel';
import { useLayerFlag, useLayerValue, useNavStore } from '../useNav';

/**
 * A page asked for while it is already open, with a gig or a chat in front of
 * it (a "Setlist updated" notification read from a gig opened over the
 * Repertoire): it must come to the front, not stay hidden behind.
 */
describe('a page already open beneath a gig or a chat comes to the front', () => {
  for (const id of HUB_IDS) {
    for (const over of ['event', 'chat'] as const) {
      it(`${id}, under a ${over}: as a flag`, () => {
        const { result } = renderHook(() => {
          const nav = useNavStore();
          return { nav, flag: useLayerFlag(nav, id) };
        });
        act(() => result.current.flag[1](true));
        act(() => result.current.nav.openDetail(over, { id: 'x' }));
        expect(result.current.nav.top.detail?.id).toBe(over);
        act(() => result.current.flag[1](true));
        expect(result.current.nav.top.hub?.id).toBe(id);
        expect(result.current.nav.top.detail).toBeNull();
      });

      it(`${id}, under a ${over}: with a value`, () => {
        const { result } = renderHook(() => {
          const nav = useNavStore();
          return { nav, value: useLayerValue<string>(nav, id) };
        });
        act(() => result.current.value[1]('v'));
        act(() => result.current.nav.openDetail(over, { id: 'x' }));
        act(() => result.current.value[1]('v'));
        expect(result.current.nav.top.hub?.id).toBe(id);
        expect(result.current.nav.top.detail).toBeNull();
      });
    }
  }
});

describe('and what it covers waits beneath', () => {
  const open = (twoPane: boolean) => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      nav.twoPane.current = twoPane;
      return { nav, repertoire: useLayerFlag(nav, 'repertoire') };
    });
    act(() => result.current.repertoire[1](true));
    act(() => result.current.nav.openDetail('event', 'gig'));
    act(() => result.current.repertoire[1](true));
    return result;
  };

  it('Back returns to the gig, then to the page beneath it, one step at a time', () => {
    const result = open(false);
    act(() => void result.current.nav.back());
    expect(result.current.nav.top.detail?.id).toBe('event');
    act(() => void result.current.nav.back());
    expect(result.current.nav.top).toMatchObject({ hub: { id: 'repertoire' }, detail: null });
  });

  it('on two columns the page is beside the gig already: both stay', () => {
    expect(open(true).current.nav.top).toMatchObject({ hub: { id: 'repertoire' }, detail: { id: 'event' } });
  });

  it('on two columns with a gig kept beside its chat, the page is hidden: it comes to the front', () => {
    const result = open(true);
    act(() => result.current.nav.openDetail('chat', 'c', 'detail'));
    act(() => result.current.repertoire[1](true));
    expect(result.current.nav.top.detail).toBeNull();
    act(() => void result.current.nav.back());
    expect(result.current.nav.top.detail?.id).toBe('chat');
  });

  it('a tab opened by a notification is in front, and Back returns to the gig', () => {
    const { result } = renderHook(() => useNavStore());
    act(() => result.current.openDetail('event', 'gig'));
    act(() => result.current.openTab('Home'));
    expect(result.current.top).toMatchObject({ tab: 'Home', hub: null, detail: null });
    act(() => void result.current.back());
    expect(result.current.top.detail?.id).toBe('event');
    act(() => void result.current.back());
    const home = result.current.now();
    act(() => result.current.openTab('Home'));
    expect(result.current.now()).toBe(home);
  });

  it('a gig, or the chat a gig was opened from, never takes the place of the gig on screen', () => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      return { nav, gig: useLayerValue<string>(nav, 'event', { from: () => 'list' }), chat: useLayerValue<string>(nav, 'chat') };
    });
    const { nav } = result.current;
    act(() => result.current.chat[1]('c'));
    act(() => nav.openDetail('event', 'one', 'detail'));
    for (const [open, back] of [
      [() => result.current.gig[1]('two'), 'two'],
      [() => result.current.chat[1]('c'), 'c'],
    ] as const) {
      act(() => nav.inFront(open));
      expect(result.current.nav.top.detail?.arg).toBe(back);
      act(() => nav.inFront(open)); // the same one again: once is enough
      act(() => void nav.back());
      expect(result.current.nav.top.detail?.arg).toBe('one');
    }
  });

  it('asked for again while a page drawn over it was in front, the tab is a step of its own', () => {
    const { result } = renderHook(() => useNavStore());
    act(() => result.current.openTab('Home', { again: true }));
    expect(result.current.state.stack).toHaveLength(2);
  });
});
