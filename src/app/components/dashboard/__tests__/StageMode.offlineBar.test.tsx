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

afterEach(() => {
  cleanup();
  reportNetworkStatus(true);
});

// Audit 12-15 C-13: at a venue with no signal, Live showed the app's yellow bar
// and its own "Offline · content from" tag under it. One quiet message now.
const songs: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Canal Street', key: 'C' }];
const live: StageLiveControls = {
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(),
  leaderSeen: true, connected: false, isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(),
};
const stage = () =>
  render(<StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live} offlineFrom="2026-11-27T19:05:00" onClose={vi.fn()} />);

describe('Live under the app offline bar (C-13)', () => {
  it("the app's bar is up: Live doesn't repeat Offline under it", () => {
    reportNetworkStatus(false);
    stage();
    expect(screen.queryByText(/Offline · content from/)).toBeNull();
  });

  it('online, songs from the saved pack: Live still says where they come from', () => {
    stage();
    expect(screen.getByText(/Offline · content from/)).toBeTruthy();
    act(() => reportNetworkStatus(false));
    expect(screen.queryByText(/Offline · content from/)).toBeNull();
  });

  it('on stage the bar takes the dark look, not the warning yellow', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
    const css = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/stage.css`, 'utf8');
    expect(css).toMatch(/:root:has\(\.bw-stage\) \.bw-offline-bar\.bg-warning \{[^}]*background-color: #000;/);
  });
});
