import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, within, screen, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { FOLLOW_TEMPO_KEY } from '../StageFollow';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
  localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
});
const chart = {
  v: 1 as const, source: 'ireal' as const, title: 'Canal Street', time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] },
  ],
};
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on tight';
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics, chart },
  { id: 'r2', songId: 's2', title: 'Harbor Lights', key: 'G', lyrics: '[G]Harbor lights are [D]calling' },
];
const live = (state: PlayheadState, offset: number, v2: boolean): StageLiveControls => ({
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: false, offset, set: vi.fn(), clientId: 'member-phone' },
  ...(v2 ? { v2: true, followMode: 'following' as const } : {}),
});
const Stage = ({ c }: { c: StageLiveControls }) => (
  <StageMode kind="gig" title="Friday" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={c} onClose={vi.fn()} />
);
const lit = (sel: string) => document.querySelector(sel)?.hasAttribute('data-follow-now') ?? false;

/**
 * 12-14 store capture: the leader's playhead reached a follower before the two
 * clocks were measured. The lit line must move to the leader's place as soon as
 * the offset settles, with no new state from the leader (no Stop, no Play).
 */
describe.each([false, true])('the lit line once the clock offset settles (live v2: %s)', (v2) => {
  it("moves to the leader's bar without a new state from the leader", () => {
    // The leader's clock is 5 s ahead; the song has played 5 s in its time (bar 2: line 2).
    const state = startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() + 5000 - 5000 });
    const { rerender } = render(<Stage c={live(state, 0, v2)} />);
    const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
    if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
    // Not measured yet: read on this phone's clock, the song has just started.
    expect(lit('[data-line="0:0"]')).toBe(true);
    rerender(<Stage c={live(state, 5000, v2)} />);
    act(() => {});
    expect(lit('[data-line="0:1"]')).toBe(true);
    expect(lit('[data-line="0:0"]')).toBe(false);
  });
});
