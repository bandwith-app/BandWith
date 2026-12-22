/**
 * "Payment received" tapped with an invitation still to answer: the invitation waits until the
 * person leaves the page the notification opened (train 1.0.37, b2-nav's matrix).
 */
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNavStore } from '../useNav';
import { useNoticeInFront } from '../useNoticeInFront';

const start = () =>
  renderHook(() => {
    const nav = useNavStore('Home');
    return { nav, notice: useNoticeInFront(nav) };
  }).result;

describe('a page opened from a notification', () => {
  it('holds back what comes up by itself until the person goes back', () => {
    const r = start();
    expect(r.current.notice.inFront).toBe(false);
    act(() => { r.current.nav.inFront(() => r.current.nav.openHub('members')); r.current.notice.mark(); });
    expect(r.current.notice.inFront).toBe(true);
    act(() => { r.current.nav.back(); });
    expect(r.current.notice.inFront).toBe(false);
  });

  it('opened again by hand later: nothing is held back', () => {
    const r = start();
    act(() => { r.current.nav.openHub('members'); r.current.notice.mark(); });
    act(() => { r.current.nav.go('Events'); });
    act(() => { r.current.nav.openHub('members'); });
    expect(r.current.notice.inFront).toBe(false);
  });

  it('something opened inside that page: still there', () => {
    const r = start();
    act(() => { r.current.nav.openHub('inbox'); r.current.notice.mark(); });
    act(() => { r.current.nav.openDetail('notification', { id: 'n1' }); });
    expect(r.current.nav.top.hub?.id).toBe('inbox');
    expect(r.current.notice.inFront).toBe(true);
  });

  it('a gig: held back while it loads, then until the person leaves the gig', () => {
    const r = start();
    act(() => r.current.notice.mark(true));
    expect(r.current.notice.inFront).toBe(true);
    act(() => { r.current.nav.inFront(() => r.current.nav.openDetail('event', { id: 'gig-1' })); r.current.notice.mark(); });
    expect(r.current.notice.inFront).toBe(true);
    act(() => { r.current.nav.back(); });
    expect(r.current.notice.inFront).toBe(false);
  });

  it('a gig that could not open, or a notification that only leads Home: nothing is held back', () => {
    const r = start();
    act(() => r.current.notice.mark(true));
    act(() => r.current.notice.clear());
    expect(r.current.notice.inFront).toBe(false);
    act(() => { r.current.nav.openTab('Home'); r.current.notice.mark(); });
    expect(r.current.notice.inFront).toBe(false);
  });
});
