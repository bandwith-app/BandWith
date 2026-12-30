import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { reportNetworkStatus } from '@/lib/offline/networkState';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const songs: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', lyrics: '[C]Walking down to [F]Canal Street' }];
const live: StageLiveControls = {
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, leaderHere: true, leaderName: 'Leo',
  connected: true, isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(), v2: true, followMode: 'following',
};

let seen: DocumentVisibilityState = 'visible';
const turn = (to: DocumentVisibilityState) => act(() => {
  seen = to;
  document.dispatchEvent(new Event('visibilitychange'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  reportNetworkStatus(true);
});

// Walk 12-R: a phone cuts an app's network while it is behind others. The app's bar waits to be sure before it
// says so (onlineToSay.ts), Live's top line said "Offline · not following" at once and took it back a moment after.
describe('Live, back from another app', () => {
  it('says there is no signal only once it lasts', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    render(<StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live} onClose={vi.fn()} />);
    turn('hidden');
    act(() => reportNetworkStatus(false));
    turn('visible');
    expect(screen.queryAllByText(/^Offline · not following/)).toHaveLength(0);
    expect(screen.queryAllByText('No signal')).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(7_000));
    expect(screen.getAllByText(/^Offline · not following/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('No signal').length).toBeGreaterThan(0);
  });
});
