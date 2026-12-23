/**
 * "Payment received" tapped with an invitation still to answer: the invitation waits until the
 * person leaves the page the notification opened (train 1.0.37, b2-nav's matrix).
 */
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useLayerValue, useNavStore } from '../useNav';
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

  /** As the app opens a gig (setSelectedEvent). */
  const withGigs = () =>
    renderHook(() => {
      const nav = useNavStore('Home');
      const [gig, setGig] = useLayerValue<{ id: string }>(nav, 'event', { same: (a, b) => a.id === b.id });
      return { nav, gig, setGig, notice: useNoticeInFront(nav) };
    }).result;

  it('two columns, the gig Home already shows: a step of its own, held back until Back to Home', () => {
    const r = withGigs();
    act(() => r.current.nav.inFront(() => r.current.setGig({ id: 'g1' }), { own: true }));
    act(() => r.current.notice.mark(true));
    act(() => { r.current.nav.inFront(() => r.current.setGig({ id: 'g1' })); r.current.notice.mark(); });
    expect(r.current.notice.inFront).toBe(true);
    act(() => { r.current.nav.back(); });
    expect(r.current.notice.inFront).toBe(false);
    expect(r.current.nav.top).toMatchObject({ tab: 'Home', detail: null });
  });

  it('that gig deleted, or its band left: closed once, no copy of it stays beside Home', () => {
    for (const same of [true, false]) {
      const r = withGigs();
      const gig = { id: 'g1' };
      act(() => r.current.nav.inFront(() => r.current.setGig(gig), { own: true }));
      act(() => r.current.nav.inFront(() => r.current.setGig(same ? gig : { id: 'g1' })));
      expect(r.current.nav.top.detail).toMatchObject({ arg: { id: 'g1' } });
      expect(r.current.nav.top.detail?.own).toBeUndefined();
      act(() => r.current.setGig(null));
      expect(r.current.gig).toBeNull();
      expect(r.current.nav.top.tab).toBe('Home');
    }
  });

  it('a gig that could not open leaves the page opened before it held back', () => {
    const r = start();
    act(() => { r.current.nav.openHub('members'); r.current.notice.mark(); });
    act(() => r.current.notice.mark(true));
    act(() => r.current.notice.mark(true)); // tapped twice
    act(() => r.current.notice.clear());
    expect(r.current.notice.inFront).toBe(true);
    act(() => { r.current.nav.back(); });
    expect(r.current.notice.inFront).toBe(false);
  });

  it('a gig opened over the Inbox: Back to the Inbox is leaving it', () => {
    const r = withGigs();
    act(() => r.current.nav.openHub('inbox'));
    act(() => r.current.notice.mark(true));
    act(() => { r.current.nav.inFront(() => r.current.setGig({ id: 'g1' })); r.current.notice.mark(); });
    expect(r.current.notice.inFront).toBe(true);
    act(() => { r.current.nav.back(); });
    expect(r.current.nav.top.hub?.id).toBe('inbox');
    expect(r.current.notice.inFront).toBe(false);
  });

  it('clear() is about a gig still loading, never about the page already open', () => {
    const r = start();
    act(() => { r.current.nav.openHub('members'); r.current.notice.mark(); });
    act(() => r.current.notice.clear());
    expect(r.current.notice.inFront).toBe(true);
  });
});
