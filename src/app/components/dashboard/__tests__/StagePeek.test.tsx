import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StagePeekPill } from '../StagePeek';

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Live v2 (plan L1): while a member peeks, the pill says in words when the
// screen comes back, and offers "Stay here".
describe('StagePeekPill', () => {
  it('counts down in words, "Back now" goes back, "Stay here" stays', () => {
    const follow = vi.fn();
    const stay = vi.fn();
    render(<StagePeekPill until={Date.now() + 8000} accentColor="#c6f432" onFollow={follow} onStay={stay} />);
    const back = screen.getByRole('button', { name: /Back to the band in 8 s/ });
    act(() => vi.advanceTimersByTime(2_100));
    expect(back.textContent).toMatch(/6 s/);
    fireEvent.click(back);
    expect(follow).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(stay).toHaveBeenCalledTimes(1);
  });

  it('the ring shows the time left (a progress bar for screen readers)', () => {
    render(<StagePeekPill until={Date.now() + 8000} accentColor="#c6f432" onFollow={vi.fn()} onStay={vi.fn()} />);
    const ring = screen.getByRole('progressbar');
    expect(ring.getAttribute('aria-valuenow')).toBe('8');
    act(() => vi.advanceTimersByTime(4_000));
    expect(ring.getAttribute('aria-valuenow')).toBe('4');
  });

  it('targets are stage-sized (at least 56 px)', () => {
    render(<StagePeekPill until={Date.now() + 8000} accentColor="#c6f432" onFollow={vi.fn()} onStay={vi.fn()} />);
    for (const b of screen.getAllByRole('button')) expect(b.className).toMatch(/min-h-14/);
  });
});
