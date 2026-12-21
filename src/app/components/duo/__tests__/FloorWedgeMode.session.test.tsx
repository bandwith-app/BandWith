import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { computePosture, updatePosture, LAPTOP_POSE_PREF, SETTLE_MS } from '@/lib/posture';
import { FloorWedgeMode } from '../modes/FloorWedgeMode';
import { StageMode, type StageLiveControls, type StageSong } from '@/app/components/dashboard/StageMode';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';
import { endSession, sessionStatus, startSession, type SessionState } from '@/lib/rehearsalSession';

/**
 * Block 8, case 245 (12-20 feedback): the Duo folded like a laptop, Live on a
 * rehearsal. The rehearsal's own controls (End, the summary) were only in the
 * unfolded Live screen, under the floor wedge; a summary shown after ending
 * stayed under it. Now the lyrics are on top, and the deck under them has the
 * next song, the notes and End rehearsal; the summary is never under Live.
 */

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const tabletop = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => {
    updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' }));
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS);
  });
  vi.useRealTimers();
};

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
  localStorage.removeItem(LAPTOP_POSE_PREF);
});

const songs = [
  { id: 'r1', songId: 's1', title: 'Ferry Lights', lyrics: '[Verse]\nFerry lights across the water' },
  { id: 'r2', songId: 's2', title: 'Valerie', lyrics: 'Rain on the rooftop' },
];

const T0 = Date.now() - 12 * 60_000;
const session = (state: SessionState | null, over: Partial<RehearsalSessionControls> = {}): RehearsalSessionControls => ({
  enabled: true,
  ready: true,
  alreadyEnded: false,
  state,
  status: sessionStatus(state),
  unsaved: false,
  justEnded: false,
  dismissSummary: vi.fn(),
  canControl: true,
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  end: vi.fn(),
  ...over,
});
const running = () => startSession(T0);
const ended = () => endSession(startSession(T0), Date.now());

const deck = () => within(screen.getByRole('region', { name: 'Song controls' }));

describe('245 · the floor wedge (Live v1 in Laptop pose) on a rehearsal', { timeout: 30_000 }, () => {
  it('lyrics on top; under them the next song and End rehearsal, which asks first', () => {
    tabletop();
    const s = session(running());
    render(<FloorWedgeMode songs={songs} rehearsal lyricsOn session={s} onClose={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Now playing' })).toHaveTextContent('Ferry lights across the water');
    expect(deck().getByText('Next: Valerie')).toBeTruthy();
    fireEvent.click(deck().getByRole('button', { name: 'End rehearsal' }));
    expect(s.end).not.toHaveBeenCalled();
    expect(deck().getByText('End rehearsal?')).toBeTruthy();
    fireEvent.click(deck().getByRole('button', { name: 'End now' }));
    expect(s.end).toHaveBeenCalledOnce();
  });

  it('Keep going takes the question back', () => {
    tabletop();
    const s = session(running());
    render(<FloorWedgeMode songs={songs} rehearsal lyricsOn session={s} onClose={vi.fn()} />);
    fireEvent.click(deck().getByRole('button', { name: 'End rehearsal' }));
    fireEvent.click(deck().getByRole('button', { name: 'Keep going' }));
    expect(deck().queryByText('End rehearsal?')).toBeNull();
    expect(s.end).not.toHaveBeenCalled();
  });

  it('members get no End', () => {
    tabletop();
    render(<FloorWedgeMode songs={songs} rehearsal lyricsOn session={session(running(), { canControl: false })} onClose={vi.fn()} />);
    expect(deck().queryByRole('button', { name: 'End rehearsal' })).toBeNull();
  });

  it('once ended, Summary is on the deck for everyone', () => {
    tabletop();
    const onShowSummary = vi.fn();
    render(<FloorWedgeMode songs={songs} rehearsal lyricsOn session={session(ended(), { canControl: false })} onShowSummary={onShowSummary} onClose={vi.fn()} />);
    fireEvent.click(deck().getByRole('button', { name: 'Summary' }));
    expect(onShowSummary).toHaveBeenCalledOnce();
  });
});

const liveV2 = (): StageLiveControls => ({
  v2: true,
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  followMode: 'following',
  setFollowing: vi.fn(),
  stayHere: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: true,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
});
const stageSongs: StageSong[] = songs;

describe('245 · the rehearsal summary is never under the Live screen', { timeout: 30_000 }, () => {
  it('Stage mode tells its parent while the summary is up (the floor wedge steps aside)', () => {
    const onSummaryOpenChange = vi.fn();
    const { rerender } = render(
      <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Thu" steps={[]} songs={stageSongs} session={session(running())} onSummaryOpenChange={onSummaryOpenChange} onClose={vi.fn()} />,
    );
    expect(onSummaryOpenChange).not.toHaveBeenCalledWith(true);
    rerender(
      <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Thu" steps={[]} songs={stageSongs} session={session(ended(), { justEnded: true })} onSummaryOpenChange={onSummaryOpenChange} onClose={vi.fn()} />,
    );
    expect(screen.getByRole('dialog', { name: 'Rehearsal summary' })).toBeTruthy();
    expect(onSummaryOpenChange).toHaveBeenLastCalledWith(true);
  });

  it('Summary asked from the floor wedge opens it in Stage mode', () => {
    const { rerender } = render(
      <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Thu" steps={[]} songs={stageSongs} session={session(ended())} summaryRequest={0} onClose={vi.fn()} />,
    );
    expect(screen.queryByRole('dialog', { name: 'Rehearsal summary' })).toBeNull();
    rerender(<StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Thu" steps={[]} songs={stageSongs} session={session(ended())} summaryRequest={1} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Rehearsal summary' })).toBeTruthy();
  });

  it('Live v2 in Laptop pose: the deck has End rehearsal; the summary is not covered by the fold split', () => {
    tabletop();
    localStorage.setItem('bw-song-view', 'lyrics');
    const { rerender } = render(
      <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Thu" steps={[]} songs={stageSongs} bandId="b1" live={liveV2()} session={session(running())} onClose={vi.fn()} />,
    );
    const foldDeck = document.querySelector('.bw-fold-deck') as HTMLElement | null;
    expect(foldDeck).not.toBeNull();
    expect(within(foldDeck!).getByRole('button', { name: 'End rehearsal' })).toBeTruthy();
    rerender(
      <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Thu" steps={[]} songs={stageSongs} bandId="b1" live={liveV2()} session={session(ended(), { justEnded: true })} onClose={vi.fn()} />,
    );
    expect(screen.getByRole('dialog', { name: 'Rehearsal summary' })).toBeTruthy();
    expect(document.querySelector('.bw-fold-split')).toBeNull();
  });
});
