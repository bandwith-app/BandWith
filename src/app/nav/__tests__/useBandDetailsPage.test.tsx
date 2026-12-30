import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useNavStore } from '../useNav';
import { useBandDetailsPage } from '../useBandDetailsPage';

// Owner, Dec 29: Band details stayed lit, and on screen, whatever was opened after it.
const start = () => {
  const { result } = renderHook(() => {
    const nav = useNavStore('Home');
    const [open, set] = useBandDetailsPage(nav);
    return { nav, open, set };
  });
  act(() => result.current.nav.go('Settings'));
  act(() => result.current.set(true));
  expect(result.current.open).toBe(true);
  return result;
};

describe('Band details belong to the opening of Band they were opened from', () => {
  it('another section, then Band again: not there', () => {
    const r = start();
    act(() => r.current.nav.go('Home'));
    expect(r.current.open).toBe(false);
    act(() => r.current.nav.go('Settings'));
    expect(r.current.open).toBe(false);
  });

  it('a notification in front covers them, and Back finds them', () => {
    const r = start();
    act(() => r.current.nav.openDetail('notification', { id: 'n1' }));
    expect(r.current.open).toBe(false);
    act(() => void r.current.nav.back());
    expect(r.current.open).toBe(true);
  });

  it('prices opened over Band cover them', () => {
    const r = start();
    act(() => r.current.nav.openHub('pricing', undefined, { over: true }));
    expect(r.current.open).toBe(false);
  });

  it('the profile the app keeps beside the list is not in the way', () => {
    const r = start();
    act(() => r.current.nav.openDetail('profile', true));
    expect(r.current.open).toBe(true);
  });

  it('asked for from the prices of a gig: open in the Band that opens now', () => {
    const { result: r } = renderHook(() => {
      const nav = useNavStore('Home');
      const [open, set] = useBandDetailsPage(nav);
      return { nav, open, set };
    });
    act(() => {
      r.current.nav.openHub('identity');
      r.current.set(true);
    });
    expect(r.current.open).toBe(true);
  });
});
