import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HUB_IDS, layerIn, placeKey, topOf } from '../navModel';
import { useBeneath } from '../useBeneath';
import { closeEveryCopy, useLayerFlag, useLayerValue, useNavStore } from '../useNav';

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

  it('the gig already beneath a page drawn over it is a step of its own: Back returns to that page', () => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      return { nav, gig: useLayerValue<string>(nav, 'event') };
    });
    const { nav } = result.current;
    act(() => result.current.gig[1]('one'));
    const before = topOf(nav.now());
    act(() => nav.inFront(() => result.current.gig[1]('one'), { again: true }));
    expect(result.current.nav.top.detail).toMatchObject({ id: 'event', arg: 'one' });
    expect(placeKey(topOf(nav.now()))).not.toBe(placeKey(before));
    act(() => void nav.back());
    expect(topOf(nav.now())).toBe(before);
  });

  it('a page over the gig (its residency, the band prices), that gig from a notification: in front, and Back returns to the page', () => {
    for (const own of [false, true]) {
      const { result } = renderHook(() => {
        const nav = useNavStore();
        return { nav, gig: useLayerValue<string>(nav, 'event') };
      });
      const { nav } = result.current;
      act(() => nav.inFront(() => result.current.gig[1]('one'), { own }));
      act(() => nav.openHub('residency', { seriesId: 's' }, { over: true }));
      act(() => nav.inFront(() => result.current.gig[1]('one')));
      expect(result.current.nav.top.over).toBeFalsy();
      expect(result.current.nav.top).toMatchObject({ detail: { id: 'event', arg: 'one' } });
      act(() => void nav.back());
      expect(result.current.nav.top.over?.id).toBe('residency');
      // Deleted: closed until no copy of it is left.
      act(() => nav.inFront(() => result.current.gig[1]('one')));
      act(() => closeEveryCopy(nav, 'event', (g) => g === 'one'));
      expect(nav.now().stack.some((p) => layerIn(p, 'event'))).toBe(false);
    }
  });

  it('a gig declined from a notification over its own chat: the closing stops at the chat', () => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      return { nav, gig: useLayerValue<string>(nav, 'event') };
    });
    const { nav } = result.current;
    act(() => nav.openDetail('event', 'one'));
    act(() => nav.openDetail('chat', 'c', 'detail'));
    act(() => nav.inFront(() => result.current.gig[1]('one')));
    expect(topOf(nav.now()).detail?.id).toBe('event');
    act(() => closeEveryCopy(nav, 'event', (g) => topOf(nav.now()).detail?.id === 'event' && g === 'one'));
    expect(topOf(nav.now()).detail?.id).toBe('chat');
  });

  it('two columns: a hub beside a gig stays; behind a chat drawn over both it comes in front', () => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      return { nav, card: useLayerValue<string>(nav, 'card'), chat: useLayerValue<string>(nav, 'chat') };
    });
    const { nav } = result.current;
    nav.twoPane.current = true;
    act(() => result.current.card[1]('quotes'));
    act(() => result.current.chat[1]('c'));
    const beside = nav.now();
    act(() => result.current.card[1]('quotes'));
    expect(nav.now()).toBe(beside);
    document.documentElement.setAttribute('data-bw-chat-context', '');
    try {
      act(() => result.current.card[1]('quotes'));
    } finally {
      document.documentElement.removeAttribute('data-bw-chat-context');
    }
    expect(topOf(nav.now())).toMatchObject({ hub: { id: 'card' }, detail: null });
    act(() => void nav.back());
    expect(topOf(nav.now()).detail?.id).toBe('chat');
  });

  it('a gig the app shows by itself is no step: the first Back returns to the page before', () => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      return { nav, gig: useLayerValue<string>(nav, 'event'), chat: useLayerValue<string>(nav, 'chat') };
    });
    const { nav } = result.current;
    act(() => result.current.gig[1]('mine'));
    const before = topOf(nav.now());
    const homeWithNext = () => {
      act(() => nav.openTab('Home'));
      act(() => nav.inFront(() => result.current.gig[1]('next'), { own: true }));
      expect(result.current.nav.top).toMatchObject({ tab: 'Home', detail: { arg: 'next' } });
    };
    homeWithNext();
    act(() => void nav.back());
    expect(topOf(nav.now())).toBe(before);
    // Its own Close too, and its chat is a step over it.
    homeWithNext();
    act(() => nav.openDetail('chat', 'c', 'detail'));
    act(() => void nav.back());
    expect(result.current.nav.top.detail?.arg).toBe('next');
    act(() => result.current.gig[1](null));
    expect(topOf(nav.now())).toBe(before);
    // Another gig picked in its place is the user's: Back stops at Home first.
    homeWithNext();
    act(() => result.current.gig[1]('picked'));
    act(() => void nav.back());
    expect(result.current.nav.top).toMatchObject({ tab: 'Home', detail: null });
    act(() => void nav.back());
    expect(topOf(nav.now())).toBe(before);
  });

  it('at the very start: closing Home’s next gig, or one picked in its place, leaves Home', () => {
    for (const pick of [false, true]) {
      const { result } = renderHook(() => {
        const nav = useNavStore();
        return { nav, gig: useLayerValue<string>(nav, 'event') };
      });
      const { nav } = result.current;
      act(() => nav.inFront(() => result.current.gig[1]('next'), { own: true }));
      expect(nav.now().stack).toHaveLength(1);
      if (pick) act(() => result.current.gig[1]('picked'));
      act(() => void nav.back());
      expect(result.current.nav.top).toMatchObject({ tab: 'Home', detail: null });
      expect(nav.now().stack).toHaveLength(1);
    }
  });

  it('the app never puts a gig over what the user has open, and it does not change the place', () => {
    const { result } = renderHook(() => {
      const nav = useNavStore();
      return { nav, gig: useLayerValue<string>(nav, 'event'), chat: useLayerValue<string>(nav, 'chat') };
    });
    const { nav } = result.current;
    const bare = placeKey(topOf(nav.now()));
    act(() => nav.inFront(() => result.current.gig[1]('next'), { own: true }));
    expect(placeKey(topOf(nav.now()))).toBe(bare);
    act(() => void nav.back());
    act(() => result.current.chat[1]('c'));
    const chat = nav.now();
    act(() => nav.inFront(() => result.current.gig[1]('next'), { own: true }));
    expect(nav.now()).toBe(chat);
  });

  it('a tab that only carries a page says so, and a menu item is told from Back', () => {
    const { result } = renderHook(() => useNavStore());
    const nav = result.current;
    act(() => nav.openDetail('event', 'one'));
    act(() => nav.openTab('Home', { carries: 'bandFiles' }));
    expect(topOf(nav.now())).toMatchObject({ tab: 'Home', detail: null, carries: 'bandFiles' });
    const { goes } = nav;
    const before = goes.current;
    act(() => void nav.back());
    expect(goes.current).toBe(before);
    expect(topOf(nav.now()).detail?.arg).toBe('one');
    act(() => nav.go('Home', { force: true }));
    expect(goes.current).toBe(before + 1);
  });

  it('a page waits beneath only what opened after it', () => {
    const { result, rerender } = renderHook(({ page, front }: { page: string | null; front?: number }) => useBeneath(page, front), {
      initialProps: { page: null, front: 1 } as { page: string | null; front?: number },
    });
    const at = (page: string | null, front?: number) => { rerender({ page, front }); return result.current; };
    expect(at('quote', 1)).toBe(false); // opened over the gig beside the list
    expect(at('quote', 2)).toBe(true); // a notification's gig, after it
    expect(at('quote', 1)).toBe(false); // Back
    expect(at('quote', 3)).toBe(true);
    expect(at('quote again', 3)).toBe(false); // picked in the list
    expect(at('quote again')).toBe(false);
    expect(at(null, 4)).toBe(false);
  });

  it('a page asked for before the gig waits beneath it, however late it opens', () => {
    const early = { over: 1 };
    const { result, rerender } = renderHook(({ page, front, asked }: { page: string | null; front?: number; asked?: { over?: number } }) => useBeneath(page, front, asked), {
      initialProps: { page: null, front: 2 } as { page: string | null; front?: number; asked?: { over?: number } },
    });
    const at = (page: string | null, front?: number, asked?: { over?: number }) => { rerender({ page, front, asked }); return result.current; };
    expect(at('quote', 2, early)).toBe(true); // asked over gig 1, open once gig 2 is there
    expect(at('quote', 1, early)).toBe(false); // Back
    expect(at('quote', 2, early)).toBe(true);
    expect(at('editor', 2, early)).toBe(false); // opened by hand over gig 2: that request is spent
    expect(at('quote', 2, early)).toBe(false);
    expect(at('editor again', 2, { over: 1 })).toBe(false); // an older request lands on it: still in front
    expect(at('quote again', 2, { over: 2 })).toBe(false);
    expect(at('quote again', 1, { over: 2 })).toBe(false); // an older gig comes back into view
  });

  it('asked for again while a page drawn over it was in front, the tab is a step of its own', () => {
    const { result } = renderHook(() => useNavStore());
    act(() => result.current.openTab('Home', { again: true }));
    expect(result.current.state.stack).toHaveLength(2);
  });
});
