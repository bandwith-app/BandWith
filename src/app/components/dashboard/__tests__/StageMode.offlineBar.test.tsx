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
    // Signal lost in the song: the tag stays where it is, nothing moves.
    act(() => reportNetworkStatus(false));
    expect(screen.getByText(/Offline · content from/)).toBeTruthy();
  });

  it('signal lost in a song: the top line says Offline in its place, nothing is added above the song', () => {
    render(<StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live} onClose={vi.fn()} />);
    expect(screen.getByText(/^Live · Fri 27 Nov/)).toBeTruthy();
    act(() => reportNetworkStatus(false));
    expect(screen.getByText('Offline · Fri 27 Nov')).toBeTruthy();
    expect(screen.queryByText(/^Live · Fri 27 Nov/)).toBeNull();
  });

  it('and at the next song too: the app’s bar still isn’t there, so Live goes on saying it', () => {
    const two: StageSong[] = [...songs, { id: 'r2', songId: 's2', title: 'Bay Ridge', key: 'G' }];
    const at = (index: number) => <StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={two} live={{ ...live, index }} onClose={vi.fn()} />;
    const { rerender } = render(at(0));
    act(() => reportNetworkStatus(false));
    rerender(at(1));
    expect(screen.getByText('Offline · Fri 27 Nov')).toBeTruthy();
  });

  it('the leader with no signal is not told "the band follows you"', () => {
    render(<StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={{ ...live, connected: true, isLeader: true }} onClose={vi.fn()} />);
    expect(screen.getByText(/^Leading/)).toBeTruthy();
    act(() => reportNetworkStatus(false));
    expect(screen.queryByText(/^Leading/)).toBeNull();
    expect(screen.getByText('Offline')).toBeTruthy();
  });

  it('"Offline" keeps the room of the longer words it replaces: the row under the title never loses a line', () => {
    render(<StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={{ ...live, connected: true, isLeader: true }} onClose={vi.fn()} />);
    const words = screen.getByText(/^Leading/).textContent;
    act(() => reportNetworkStatus(false));
    expect(screen.getByText('Offline').closest('[data-room]')?.getAttribute('data-room')).toBe(words);
  });

  it('on stage the black bar goes quieter', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
    const css = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/stage.css`, 'utf8');
    expect(css).toMatch(/:root:has\(\.bw-stage\) \.bw-offline-bar\.bg-black \{[^}]*color: rgba\(255, 255, 255, 0\.8\);/);
  });
});
