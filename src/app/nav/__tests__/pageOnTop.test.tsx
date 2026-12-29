/**
 * Walk 9 E1: a page opened over a form with something typed (the plan from Track) is what Back closes.
 * It asks nothing about the form beneath; what is typed on the page on top is still asked about.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { useNavStore } from '../useNav';
import { closePageOnTop } from '../closePageOnTop';
import app from '../../AuthenticatedApp.tsx?raw';

afterEach(cleanup);

const setup = () => {
  const nav = renderHook(() => useNavStore('Home'));
  act(() => nav.result.current.openHub('repertoire'));
  return nav;
};
const form = () => {
  const asked = vi.fn();
  const view = renderHook(({ dirty }: { dirty: boolean }) => useUnsavedGuard(dirty, asked), { initialProps: { dirty: false } });
  return { asked, type: () => view.rerender({ dirty: true }) };
};

describe('a page over an unsaved form', () => {
  it('Back closes the page and asks nothing about the form', () => {
    const nav = setup();
    const song = form();
    song.type();
    act(() => nav.result.current.openHub('settings', 'plan', { over: true }));
    let done = false;
    act(() => void (done = closePageOnTop(nav.result.current)));
    expect(done).toBe(true);
    expect(song.asked).not.toHaveBeenCalled();
    expect(nav.result.current.now().stack.slice(-1)[0].over ?? null).toBeNull();
  });

  it('the form that became typed only after the page opened is still the one beneath', () => {
    const nav = setup();
    const song = form();
    act(() => nav.result.current.openHub('pricing', undefined, { over: true }));
    song.type();
    act(() => void closePageOnTop(nav.result.current));
    expect(song.asked).not.toHaveBeenCalled();
  });

  it('what is typed on the page on top is asked about, and it stays until answered', () => {
    const nav = setup();
    const song = form();
    song.type();
    act(() => nav.result.current.openHub('pricing', undefined, { over: true }));
    const rates = form();
    rates.type();
    act(() => void closePageOnTop(nav.result.current));
    expect(rates.asked).toHaveBeenCalledTimes(1);
    expect(song.asked).not.toHaveBeenCalled();
    expect(nav.result.current.now().stack.slice(-1)[0].over?.id).toBe('pricing');
  });

  it('with no page on top there is nothing to do here', () => {
    const nav = setup();
    expect(closePageOnTop(nav.result.current)).toBe(false);
  });

  it('the app’s Back (Android, browser, Escape) closes it before asking the forms', () => {
    const chain = app.slice(app.indexOf('backChainRef.current = (mode'), app.indexOf('// 1. Transient Notifications'));
    expect(chain.indexOf('closePageOnTop(nav)')).toBeGreaterThan(0);
    expect(chain.indexOf('closePageOnTop(nav)')).toBeLessThan(chain.indexOf('runGuarded('));
  });
});
