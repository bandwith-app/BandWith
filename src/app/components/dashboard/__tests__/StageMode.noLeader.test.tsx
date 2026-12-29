import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';

import type { PlayheadState } from '@/lib/playhead';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { FOLLOW_TEMPO_KEY } from '../StageFollow';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  reportNetworkStatus(true);
});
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
const live = (state: PlayheadState | null, offset: number, v2: boolean, over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: false, offset, set: vi.fn(), clientId: 'member-phone' },
  ...(v2 ? { v2: true, followMode: 'following' as const } : {}),
  ...over,
});
const Stage = ({ c }: { c: StageLiveControls }) => (
  <StageMode kind="gig" title="Friday" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={c} onClose={vi.fn()} />
);

/** 2.0: the strip said "Following Leo" and the button under it "The leader leads". One name in both. */
describe('Live v2, following', () => {
  it('says who leads by name, and "The leader leads" only without one', () => {
    const { rerender } = render(<Stage c={live(null, 0, true, { leaderHere: true, leaderName: 'Leo' })} />);
    const button = () => document.querySelector('[data-state="following"]');
    expect(button()).toHaveTextContent('Leo leads');
    expect(button()).not.toHaveTextContent('The leader leads');
    rerender(<Stage c={live(null, 0, true, { leaderHere: true, leaderName: null })} />);
    expect(button()).toHaveTextContent('The leader leads');
  });
});

/**
 * 12-14 store capture: offline with no leader connected, a member's Live
 * still said "Following". It now says it waits for the leader and that the
 * member is on their own (Prev / Next move them, useStageLive).
 */
describe('Live v2 with no leader connected', () => {
  it('says "Waiting for the leader · On your own", never "Following"', () => {
    render(<Stage c={live(null, 0, true, { leaderHere: false, leaderSeen: true })} />);
    expect(document.querySelector('[data-state="alone"]')).toHaveTextContent('Waiting for the leader');
    expect(document.querySelector('[data-state="alone"]')).toHaveTextContent('On your own');
    expect(document.querySelector('[data-state="following"]')).toBeNull();
    expect(screen.queryByText('Following')).toBeNull();
  });

  // Fourth walk, X1: a step with no signal stays. The bar says nothing is followed, not "Back now · Auto in 8 s", nor "Looking".
  it('a step made with no signal: "No signal" in the bar, on your own, no way back that runs by itself', () => {
    reportNetworkStatus(false);
    render(<Stage c={live(null, 0, true, { leaderHere: true, leaderName: 'Leo', index: 1, following: false, followMode: 'peeking', peekUntil: null, stayHere: vi.fn() })} />);
    expect(document.querySelector('[data-state="cut"]')).not.toBeNull();
    expect(document.querySelector('[data-state="back"]')).toBeNull();
    expect(screen.queryByText(/Looking/)).toBeNull();
    expect(screen.queryByText(/Auto in/)).toBeNull();
  });

  // Second walk, 2-E E1: "Offline · not following" on top, and under it the switch on: "Following, Leo leads".
  it.each([
    ['the browser says so before the channel does', { leaderHere: true, connected: true }, true],
    ['the channel is closed', { leaderHere: false, connected: false }, false],
  ])('no signal here (%s): one truth, and it follows again by itself', (_, over, offline) => {
    render(<Stage c={live(null, 0, true, { ...over, leaderName: 'Leo' })} />);
    if (offline) act(() => reportNetworkStatus(false));
    expect(screen.getAllByText('Offline · not following').length).toBeGreaterThan(0);
    const said = document.querySelector('[data-state="cut"]');
    expect(said).toHaveTextContent('No signal');
    // Whole, on two lines if need be (in German it was cut on a tablet).
    expect(screen.getByText('Follows again when it’s back')).not.toHaveClass('truncate');
    expect(said).toHaveTextContent('Follows again when it’s back');
    expect(screen.queryByRole('switch', { checked: true })).toBeNull();
    expect(screen.queryByText(/Leo leads|^Following/)).toBeNull();
  });

  it('no signal here: nobody can say that nobody leads, unless Bluetooth is looking and finds no one', () => {
    const over = { leaderHere: false, connected: false, canTakeLead: true, takeLead: vi.fn(), leadOpen: true };
    const { rerender } = render(<Stage c={live(null, 0, true, { ...over, bluetooth: 'bt-off' })} />);
    expect(screen.queryByText(/Nobody is leading/)).toBeNull();
    expect(document.querySelector('[data-state="cut"]')).not.toBeNull();
    rerender(<Stage c={live(null, 0, true, { ...over, bluetooth: 'searching' })} />);
    expect(document.querySelector('[data-state="take"]')).toHaveTextContent('Take the lead');
  });

  it('nobody leads and this phone can: "Take the lead" in the main place, in one tap', () => {
    const takeLead = vi.fn();
    const away = { leaderHere: false, canTakeLead: true, takeLead };
    const { rerender } = render(<Stage c={live(null, 0, true, { ...away, leadOpen: false })} />);
    // Only just away: it waits, as before.
    expect(document.querySelector('[data-state="alone"]')).toHaveTextContent('Waiting for the leader');
    rerender(<Stage c={live(null, 0, true, { ...away, leadOpen: true })} />);
    const button = screen.getByRole('button', { name: /Take the lead/ });
    expect(button.closest('[data-v2-transport]')).not.toBeNull();
    expect(button).toHaveTextContent('Nobody is leading');
    // The words changed under the finger: that tap was for what was there before.
    fireEvent.click(button);
    expect(takeLead).not.toHaveBeenCalled();
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1_000);
    fireEvent.click(button);
    expect(takeLead).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('with the leader here: Following, as before', () => {
    render(<Stage c={live(null, 0, true, { leaderHere: true })} />);
    expect(document.querySelector('[data-state="following"]')).not.toBeNull();
    expect(document.querySelector('[data-state="alone"]')).toBeNull();
  });
});
