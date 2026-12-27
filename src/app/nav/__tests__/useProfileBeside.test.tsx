/** The profile the open Duo shows beside Settings: folded, it leaves without taking the page over it (Prices & quotes, with a price typed) away. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useLayerFlag, useNavStore } from '../useNav';
import { useProfileBeside } from '../useProfileBeside';

afterEach(cleanup);
const start = (twoPane = true) => {
  const view = renderHook(
    ({ twoPane }: { twoPane: boolean }) => {
      const nav = useNavStore();
      const [identityOpen, setIdentity] = useLayerFlag(nav, 'identity');
      const [profile, setProfile] = useLayerFlag(nav, 'profile');
      const [pricing, setPricing] = useLayerFlag(nav, 'pricing');
      const onDirty = useProfileBeside({ twoPane, identityOpen, shown: profile, covered: !!nav.top.over, setShown: setProfile });
      return { nav, identityOpen, profile, pricing, setIdentity, setPricing, onDirty };
    },
    { initialProps: { twoPane } },
  );
  act(() => view.result.current.setIdentity(true));
  expect(view.result.current.profile).toBe(twoPane);
  const overIt = () => act(() => view.result.current.nav.openHub('pricing', undefined, { over: true }));
  const fold = (twoPane = false) => view.rerender({ twoPane });
  return { now: () => view.result.current, overIt, fold };
};

describe('the profile beside Settings', () => {
  it('folded: it leaves, Settings stays', () => {
    const { now, fold } = start();
    fold();
    expect([now().profile, now().identityOpen]).toEqual([false, true]);
  });
  it('folded with changes: it stays', () => {
    const { now, fold } = start();
    act(() => now().onDirty(true));
    fold();
    expect(now().profile).toBe(true);
  });
  it('folded with Prices & quotes over it: that page stays; closed, Settings is there and not the profile', () => {
    const { now, overIt, fold } = start();
    overIt();
    fold();
    expect(now().pricing).toBe(true);
    act(() => now().setPricing(false));
    expect([now().pricing, now().profile, now().identityOpen]).toEqual([false, false, true]);
  });
  it('Prices & quotes opened while folded, then unfolded and folded: that page stays in front; closed, the profile is beside Settings', () => {
    const { now, overIt, fold } = start(false);
    overIt();
    const page = now().nav.top.over?.key;
    fold(true);
    expect([now().nav.top.over?.key, now().profile]).toEqual([page, false]);
    fold();
    expect(now().nav.top.over?.key).toBe(page);
    fold(true);
    act(() => now().setPricing(false));
    expect(now().profile).toBe(true);
  });
  it('folded and opened again with that page in front: it is still there', () => {
    const { now, overIt, fold } = start();
    overIt();
    fold();
    fold(true);
    expect(now().pricing).toBe(true);
    act(() => now().setPricing(false));
    expect(now().profile).toBe(true);
  });
});
