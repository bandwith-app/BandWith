import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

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

// Made-up set for a Hoboken bar gig.
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', lyrics: '[C]Walking down to [F]Canal Street' },
  { id: 'r2', songId: 's2', title: 'Harbor Lights', key: 'G', lyrics: '[G]Harbor lights are [D]calling' },
  { id: 'r3', songId: 's3', title: 'Washington Street', key: 'D', lyrics: '[D]Down on Washington' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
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

const stageOf = (controls: StageLiveControls) => (
  <StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={controls} onClose={vi.fn()} />
);
const stage = (controls: StageLiveControls) => render(stageOf(controls));

// Daily use trial, Dec 22 (S2): Live opens on the song where it was, and says so.
describe('Live opened where it was', () => {
  it('says the song, with the way back to the top one tap away', () => {
    const startOver = vi.fn();
    stage(live({ isLeader: true, index: 1, resumed: true, startOver }));
    expect(screen.getByText('Back at Harbor Lights')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start from the top' }));
    expect(startOver).toHaveBeenCalledTimes(1);
  });

  it('the band went back to the top: Undo is there', () => {
    const { rerender } = stage(live({ isLeader: true, index: 1, resumed: true, startOver: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: 'Start from the top' }));
    rerender(stageOf(live({ isLeader: true, index: 0, resumed: false })));
    expect(screen.getByRole('button', { name: /Moved the band to Canal Street · Undo/ })).toBeTruthy();
  });

  it('a member whose leader is on another song: the way to it, not to the top', () => {
    const startOver = vi.fn();
    stage(live({ index: 1, resumed: true, leaderElsewhere: true, startOver }));
    expect(screen.queryByRole('button', { name: 'Start from the top' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Follow leader' }));
    expect(startOver).toHaveBeenCalledTimes(1);
  });

  it('not there on a first opening, or once the band moved', () => {
    stage(live({ isLeader: true, index: 1, resumed: false, startOver: vi.fn() }));
    expect(screen.queryByText(/^Back at/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start from the top' })).toBeNull();
  });
});

describe('the song on screen was removed from the setlist by someone', () => {
  it('one quiet line says which, for a while, with nothing to tap', () => {
    vi.useFakeTimers();
    try {
      stage(live({ index: 1, removed: { title: 'First Light', at: Date.now() } }));
      const line = screen.getByText('First Light was removed from the setlist');
      expect(line.getAttribute('role')).toBe('status');
      act(() => vi.advanceTimersByTime(8_100));
      expect(screen.queryByText(/was removed from the setlist/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
