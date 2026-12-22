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
