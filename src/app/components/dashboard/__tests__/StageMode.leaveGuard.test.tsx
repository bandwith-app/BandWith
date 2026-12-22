/**
 * Dec 20 feedback 243: Live with the band's click, count-in or Play running,
 * or this phone playing the backing track, asks before the tab bar (or any
 * guarded navigation) closes it: "Leave Live?" Stay / Leave, or the stage
 * manager's own question (case 241) when the audio plays here.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { runGuarded, hasUnsavedChanges } from '@/lib/unsavedGuard';
import { askToLeaveLive } from '@/lib/liveAsk';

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

/** The band's Play, started here (no audio on this device). */
const bandPlay = () => ({ playhead: { mine: true, state: { on: true } } }) as unknown as Partial<StageLiveControls>;
const renderStage = (over: { live?: StageLiveControls; regia?: StageRegia }) => {
  const onClose = vi.fn();
  render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="b1" live={over.live ?? live()} regia={over.regia} onClose={onClose} />);
  return onClose;
};

describe('Live and the tab bar (243)', () => {
  it('the band’s Play running: Exit asks "Leave Live?"', () => {
    const onClose = renderStage({ live: live(bandPlay()) });
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Leave Live?')).toBeTruthy();
  });

  // One question, whichever runs: with the audio on this device it is the
  // stage manager's (case 241), and only that one.
  it.each([
    ['the band’s Play', () => ({ live: live(bandPlay()) }), 'Leave Live?', 'Stay', 'Stop and leave'],
    ['the audio to the mixer', () => ({ regia: playing() }), 'Stop the band’s audio?', 'Stay in Live', 'Stop and exit'],
    ['both', () => ({ live: live(bandPlay()), regia: playing() }), 'Stop the band’s audio?', 'Stay in Live', 'Stop and exit'],
  ])('%s: navigation asks once; staying cancels it, leaving closes Live and goes on', async (_what, over, title, stay, leave) => {
    const onClose = renderStage(over());
    expect(hasUnsavedChanges()).toBe(true);
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    expect(screen.getByText(title)).toBeTruthy();
    expect(['Leave Live?', 'Stop the band’s audio?'].filter((q) => screen.queryByText(q))).toEqual([title]);
    const stays = screen.getAllByRole('button', { name: stay });
    fireEvent.click(stays[stays.length - 1]);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText(title)).toBeNull());
    act(() => runGuarded(go));
    fireEvent.click(screen.getByRole('button', { name: leave }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('Stay is the main (lime) answer, the way out the outline one under it (L-B5)', () => {
    renderStage({ live: live(bandPlay()) });
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    const leave = screen.getByRole('button', { name: 'Stop and leave' });
    expect(screen.getAllByRole('button', { name: 'Stay' })).toHaveLength(1);
    const [stay, second] = Array.from(leave.parentElement!.querySelectorAll('button'));
    expect(stay.textContent).toBe('Stay');
    expect(second).toBe(leave);
    expect(stay.className).toContain('bg-accent');
    expect(leave.className).not.toContain('bg-accent');
  });

  it('nothing running: navigation is not held', () => {
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={live()} onClose={vi.fn()} />);
    expect(hasUnsavedChanges()).toBe(false);
  });
});

describe('Live and a notification (12-21): it always asks', () => {
  const OVER = 'You can open it again from the gig.';
  it('nothing running: Stay keeps Live and opens nothing, Leave closes it and goes on', async () => {
    const onClose = renderStage({});
    const open = vi.fn();
    const stay = vi.fn();
    act(() => askToLeaveLive(open, stay));
    expect(screen.getByText('Leave Live?')).toBeTruthy();
    expect(screen.getByText(OVER)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(stay).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('Leave Live?')).toBeNull());
    act(() => askToLeaveLive(open));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('something running: one question, with what stops', () => {
    renderStage({ live: live(bandPlay()) });
    const open = vi.fn();
    act(() => runGuarded(() => askToLeaveLive(open)));
    expect(screen.queryByText(OVER)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop and leave' }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('nothing running: Exit still closes at once', () => {
    const onClose = renderStage({});
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Live closed: nothing to ask', () => {
    const open = vi.fn();
    askToLeaveLive(open);
    expect(open).toHaveBeenCalledTimes(1);
  });
});
