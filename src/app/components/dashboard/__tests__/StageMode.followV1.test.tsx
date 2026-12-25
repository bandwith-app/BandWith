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

describe('Live v1, audit 12-15 C-1 / C-2', () => {
  it('the leader sees, in words, that their taps move the band', () => {
    stage(live({ isLeader: true }));
    expect(screen.getByText('Leading · the band follows you')).toBeTruthy();
  });

  it("the leader's Next moves the band and offers Undo for 3 s", () => {
    const select = vi.fn();
    const go = vi.fn();
    const { rerender } = stage(live({ isLeader: true, select, go }));
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    expect(go).toHaveBeenCalledWith(1);
    // The band is on song 2 now.
    rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live({ isLeader: true, select, go, index: 1 })} onClose={vi.fn()} />);
    const undo = screen.getByRole('button', { name: /Moved the band to Harbor Lights · Undo/ });
    fireEvent.click(undo);
    expect(select).toHaveBeenCalledWith(0);
  });

  // Offline study, Dec 24: "Moved the band" with no signal and nobody on Bluetooth.
  it.each([
    ['no signal, nobody nearby', { connected: false, bluetooth: 'off' }, /^Harbor Lights, only on this device · Undo$/],
    ['no signal, leading over Bluetooth with nobody yet', { connected: false, bluetooth: 'leading', bluetoothFollowers: 0 }, /^Harbor Lights, only on this device · Undo$/],
    ['no signal, two phones on Bluetooth', { connected: false, bluetooth: 'leading', bluetoothFollowers: 2 }, /^Moved the band to Harbor Lights · Undo$/],
  ])('%s: says who really moved', (_n, link, words) => {
    const { rerender } = stage(live({ isLeader: true, ...(link as object) }));
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live({ isLeader: true, index: 1, ...(link as object) })} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: words })).toBeTruthy();
  });

  it("the leader's tap on a song row offers Undo too", () => {
    const select = vi.fn();
    const { rerender } = stage(live({ isLeader: true, select }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Washington Street' }));
    expect(select).toHaveBeenCalledWith(2);
    rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live({ isLeader: true, select, index: 2 })} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Moved the band to Washington Street · Undo/ })).toBeTruthy();
  });

  it('a member never gets the Undo', () => {
    const { rerender } = stage(live({ isLeader: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={live({ isLeader: false, index: 1 })} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
  });

  it('a member who stepped away is told so, with the way back', () => {
    const setFollowing = vi.fn();
    stage(live({ following: false, followMode: 'peeking', peekUntil: Date.now() + 8000, stayHere: vi.fn(), touchPeek: vi.fn(), setFollowing }));
    fireEvent.click(screen.getByRole('button', { name: /You're browsing · Back to the band/ }));
    expect(setFollowing).toHaveBeenCalledWith(true);
  });
});

describe('Live, audit 12-15 C-7 / C-8 / C-10 / C-11', () => {
  const click = (over: Record<string, unknown> = {}) => ({ state: null, offset: 0, mine: false, setOn: vi.fn(), ...over });

  it('the visual metronome is called "Beat light"; with no BPM it says so in words', () => {
    const withBpm: StageSong[] = songs.map((s, i) => (i === 0 ? { ...s, bpm: 96 } : s));
    const { unmount } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={withBpm} live={live({ isLeader: true, click: click() as never })} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Start the beat light · 96 BPM/ }).textContent).toContain('Beat light');
    unmount();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={live({ isLeader: true, click: click() as never })} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'No BPM for this song' }).textContent).toBe('No BPM');
  });

  it('the leader leaving with the beat light running is asked first; Stay keeps Live open', () => {
    const onClose = vi.fn();
    const running = click({ mine: true, state: { on: true, from: 'me', seq: 1, bpm: 96, startAt: Date.now(), beats: 4 } });
    const withBpm: StageSong[] = songs.map((s) => ({ ...s, bpm: 96 }));
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={withBpm} live={live({ isLeader: true, click: running as never })} onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('The beat light, the count-in and Play stop for the whole band.')).toBeTruthy();
    const stays = screen.getAllByRole('button', { name: 'Stay' });
    fireEvent.click(stays[stays.length - 1]);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Stop and leave' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('nothing running for the band: Exit leaves at once', () => {
    const onClose = vi.fn();
    stage(live({ isLeader: true }));
    cleanup();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={live({ isLeader: true })} onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
