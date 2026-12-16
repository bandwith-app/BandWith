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

const stage = (controls: StageLiveControls) =>
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={controls} onClose={vi.fn()} />);

describe('one Live leader at a time, audit 12-15 C-3 / C-4', () => {
  it("another admin follows, named, and Take the lead asks first", () => {
    const takeLead = vi.fn();
    stage(live({ canTakeLead: true, takeLead, leaderHere: true, leaderName: 'Maya' }));
    expect(screen.getByText('Following Maya')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Take the lead' }));
    expect(takeLead).not.toHaveBeenCalled();
    expect(screen.getByText('Maya leads now. They will be told, and the band follows you from this song.')).toBeTruthy();
    const confirm = screen.getAllByRole('button', { name: 'Take the lead' })[1];
    fireEvent.click(confirm);
    expect(takeLead).toHaveBeenCalledTimes(1);
  });

  it('nobody leading: one tap, no question', () => {
    const takeLead = vi.fn();
    stage(live({ canTakeLead: true, takeLead, leaderHere: false, leaderSeen: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Nobody is leading · Take the lead' }));
    expect(takeLead).toHaveBeenCalledTimes(1);
  });

  it('the leader whose lead was taken is told who', () => {
    stage(live({ canTakeLead: true, takeLead: vi.fn(), leaderHere: true, leaderName: 'Sam', leadTaken: { name: 'Sam', at: 1 } }));
    expect(screen.getByRole('status').textContent).toBe('Sam took the lead');
  });

  it('a member has no Take the lead', () => {
    stage(live({ leaderName: 'Maya' }));
    expect(screen.queryByRole('button', { name: /Take the lead/ })).toBeNull();
  });
});
