/**
 * Dec 20 feedback 243: Live with the band's click, count-in or Play running,
 * or this phone playing the backing track, asks before the tab bar (or any
 * guarded navigation) closes it: "Leave Live?" Stay / Leave.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { runGuarded, hasUnsavedChanges } from '@/lib/unsavedGuard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const songs: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Empire State of Mind', audio: 'sb://song-files/b/audio/1.mp3' }];
const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(),
  ...over,
});
const playing = (): StageRegia =>
  ({
    available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
    readiness: { withAudio: 1, ready: 1, missing: 0, noAudio: 0 }, downloading: null, cached: new Set(),
    audio: { 'sb://song-files/b/audio/1.mp3': { state: 'ready' } }, failed: [], retry: vi.fn(), nextPlayable: 0,
    checking: false, error: null, dismissError: vi.fn(), output: null, outputWarning: null, status: 'playing',
    positionMs: 1000, durationMs: 200000, loadedId: 'r1', nextIndex: null, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(),
    playExtra: vi.fn(), nowPlaying: null,
  }) as unknown as StageRegia;

describe('Live and the tab bar (243)', () => {
  it('the backing track playing here: Exit asks first', () => {
    const onClose = vi.fn();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="b1" live={live()} regia={playing()} onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Leave Live?')).toBeTruthy();
  });

  it('navigation asks; Stay cancels it, Leave closes Live and goes on', () => {
    const onClose = vi.fn();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="b1" live={live()} regia={playing()} onClose={onClose} />);
    expect(hasUnsavedChanges()).toBe(true);
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    expect(screen.getByText('Leave Live?')).toBeTruthy();
    const stays = screen.getAllByRole('button', { name: 'Stay' });
    fireEvent.click(stays[stays.length - 1]);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    act(() => runGuarded(go));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('nothing running: navigation is not held', () => {
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={live()} onClose={vi.fn()} />);
    expect(hasUnsavedChanges()).toBe(false);
  });
});
