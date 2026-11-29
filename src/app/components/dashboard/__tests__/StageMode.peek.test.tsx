import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', lyrics: '[C]Walking down to [F]Canal Street' },
  { id: 'r2', songId: 's2', title: 'Harbor Lights', key: 'G', lyrics: '[G]Harbor lights are [D]calling' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 1,
  select: vi.fn(),
  go: vi.fn(),
  following: false,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: false,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  ...over,
});

const stage = (controls: StageLiveControls) =>
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={controls} onClose={vi.fn()} />);

describe('Stage mode, live v2: a member peeking', () => {
  it('shows "Back to live in N s" and "Stay here" instead of the follow switch', () => {
    const stayHere = vi.fn();
    const setFollowing = vi.fn();
    stage(live({ followMode: 'peeking', peekUntil: Date.now() + 8000, stayHere, setFollowing, touchPeek: vi.fn() }));
    expect(screen.queryByRole('button', { name: /Follow leader/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stay here' }));
    expect(stayHere).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Back to live in \d s/ }));
    expect(setFollowing).toHaveBeenCalledWith(true);
  });

  it('any touch on the screen restarts the countdown', () => {
    const touchPeek = vi.fn();
    stage(live({ followMode: 'peeking', peekUntil: Date.now() + 8000, stayHere: vi.fn(), touchPeek }));
    fireEvent.pointerDown(screen.getByRole('dialog'));
    expect(touchPeek).toHaveBeenCalledTimes(1);
  });

  it('on your own: the usual "Follow leader" switch, no countdown, touches do nothing', () => {
    const touchPeek = vi.fn();
    stage(live({ followMode: 'own', peekUntil: null, stayHere: vi.fn(), touchPeek }));
    expect(screen.getByRole('button', { name: /Follow leader/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Stay here' })).toBeNull();
    fireEvent.pointerDown(screen.getByRole('dialog'));
    expect(touchPeek).not.toHaveBeenCalled();
  });
});
