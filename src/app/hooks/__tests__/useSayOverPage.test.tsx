/**
 * 2.0: "Offline · saved info" came up over Live and Open on Home. Where the page's own mark says
 * it, nothing covers the page: the words are only read aloud.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const seen = vi.hoisted(() => vi.fn(() => true));
vi.mock('@/app/components/bw/OfflineDot', () => ({ offlineMarkSeen: seen }));

import { useSayOverPage } from '../useSayOverPage';

let shown: Record<string, unknown> | null = null;
const toast = vi.fn((next: unknown) => {
  shown = typeof next === 'function' ? (next as (now: typeof shown) => typeof shown)(shown) : (next as typeof shown);
});
beforeEach(() => {
  vi.useFakeTimers();
  toast.mockClear();
  shown = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const start = () => {
  const h = renderHook(({ online }) => useSayOverPage(online, toast), { initialProps: { online: true } });
  const lose = () => {
    h.rerender({ online: false });
    act(() => h.result.current.say('Offline'));
  };
  const back = () => {
    h.rerender({ online: true });
    act(() => h.result.current.say('Back online'));
  };
  const rerenderOnline = () => h.rerender({ online: true });
  return { rerenderOnline, quiet: () => h.result.current.quiet, say: (w: string | null) => act(() => h.result.current.say(w)), lose, back, wait: (ms: number) => act(() => void vi.advanceTimersByTime(ms)) };
};

describe('the signal goes and comes back on an open page', () => {
  it('a mark in sight: no message over the page, the words are read aloud; the same when it is back', () => {
    seen.mockReturnValue(true);
    const p = start();
    p.lose();
    p.wait(800);
    expect(p.quiet()).toBe('Offline');
    p.back();
    expect(p.quiet()).toBe('Back online');
    p.wait(6000);
    expect(p.quiet()).toBe('');
    expect(toast).not.toHaveBeenCalled();
  });

  it('no mark in sight (a form, a sheet): the small message, both times', () => {
    seen.mockReturnValue(false);
    const p = start();
    p.lose();
    p.wait(800);
    expect(shown).toMatchObject({ message: 'Offline', minimal: true });
    p.back();
    expect(shown).toMatchObject({ message: 'Back online' });
    expect(p.quiet()).toBe('');
  });

  it('gone and back in a moment: nothing is said', () => {
    const p = start();
    p.lose();
    p.wait(300);
    p.back();
    p.wait(2000);
    expect(p.quiet()).toBe('');
    expect(toast).not.toHaveBeenCalled();
  });

  it('online and still not sent: always the message, the mark is not there', () => {
    seen.mockReturnValue(true);
    const p = start();
    p.lose();
    p.wait(800);
    p.back();
    p.say('Not sent yet: 2 changes');
    expect(shown).toMatchObject({ message: 'Not sent yet: 2 changes' });
  });

  it('the bar has it now: the words go, and only that message', () => {
    seen.mockReturnValue(false);
    const p = start();
    p.lose();
    p.wait(800);
    p.say(null);
    const clear = toast.mock.lastCall![0] as (now: unknown) => unknown;
    expect(clear({ message: 'Offline' })).toBeNull();
    const other = { message: 'Song deleted' };
    expect(clear(other)).toBe(other);
  });

  // GitHub, android (edit-both-sides): the queue said "1 change sent" just after the clash, over it.
  it.each([
    ['an error', { message: 'Tech Summit was changed elsewhere too', type: 'error' }],
    ['one with something to tap', { message: 'Song deleted', action: { label: 'Undo' } }],
    ['another message', { message: 'Done. The band’s admins were told.', type: 'success' }],
  ])('what was sent never takes the place of %s', (_what, up) => {
    seen.mockReturnValue(false);
    const p = start();
    p.lose();
    p.wait(800);
    p.rerenderOnline();
    shown = up;
    p.say('Back online · 1 change sent');
    expect(shown).toBe(up);
  });
});
