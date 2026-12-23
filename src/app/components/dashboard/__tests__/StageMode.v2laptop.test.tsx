import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles } from '../StageCountIn';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { computePosture, updatePosture, LAPTOP_POSE_PREF, SETTLE_MS } from '@/lib/posture';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** The iPhone Duo folded like a laptop (as StageMode.voicesOffline.test). */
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
  localStorage.setItem('bw-song-view', 'chords');
});
afterEach(() => {
  cleanup();
  __resetCountInStyles();
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
  localStorage.removeItem(LAPTOP_POSE_PREF);
});

// 4/4 at 120: a bar is 2 s.
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] },
  ],
};
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, chart, lyrics: '# Verse\n[C]Walking down\n# Chorus\n[F]Hold on' },
  { id: 'r2', songId: 's2', title: 'Valerie', key: 'Eb', bpm: 112, lyrics: 'Rain on the rooftop', setlistStartCue: { who: { instrument: 'Drums' }, how: 'drum_fill', bars: 1 } },
];
const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

const controls = (head: PlayheadState | null, v2 = true): StageLiveControls => ({
  v2,
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  followMode: 'following',
  setFollowing: vi.fn(),
  stayHere: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: false,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
  playhead: { state: head, mine: false, offset: 0, set: vi.fn(), clientId: 'member-phone' },
});

const deck = () => document.querySelector('.bw-fold-deck') as HTMLElement | null;
const display = () => document.querySelector('.bw-fold-display') as HTMLElement | null;

describe('Live v2 in Laptop pose (the Duo folded like a laptop): the song up, the deck down', () => {
  it('the upright half is the song; the flat half has NOW / NEXT, the section map, the next song and the transport', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    expect(display()).not.toBeNull();
    // Its own z-index: over Stage mode, and not hidden while a hub pane is open (index.css).
    expect((document.querySelector('.bw-fold-split') as HTMLElement).style.zIndex).toBe('125');
    expect(display()!.querySelector('[data-v2-laptop-song] [data-line]')).not.toBeNull();
    expect(display()!.querySelector('[data-v2-title-row]')).not.toBeNull();
    const d = within(deck()!);
    expect(deck()!.querySelector('[data-v2-now-next]')).not.toBeNull();
    expect(deck()!.querySelector('[data-v2-section-map]')).not.toBeNull();
    expect(d.getByText('Next song 02 Valerie · Drums starts: drum fill · 1 bar')).toBeTruthy();
    expect(deck()!.querySelector('[data-v2-transport]')).not.toBeNull();
    // One transport only: the deck's (none left under the fold split).
    expect(document.querySelectorAll('[data-v2-transport]')).toHaveLength(1);
    expect(d.getByRole('button', { name: 'Options' })).toBeTruthy();
    // NOW in the deck is the chord lit in the song above.
    const lit = display()!.querySelector('[data-follow-chord="now"] .bw-chord')?.textContent?.trim();
    expect(lit).toBeTruthy();
    expect(deck()!.querySelector('[data-v2-now-next] [aria-label^="Now:"]')).toHaveAttribute('aria-label', `Now: ${lit}`);
  });

  it('a song that ran to its end: the place reads as it did before pause in rehearsals', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(30_000))} onClose={vi.fn()} />);
    expect(deck()!).toHaveTextContent('Chorus · Bar 6');
  });

  it('Options opens from the deck', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    fireEvent.click(within(deck()!).getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('switch', { name: /^Full screen/ })).toBeTruthy();
  });

  it('live v2 off: no deck from Stage mode (the floor wedge handles Laptop pose)', () => {
    tabletop();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null, false)} onClose={vi.fn()} />);
    expect(deck()).toBeNull();
  });
});

describe('Live v2 owns the screen: no app or event chrome over it', () => {
  it('marks <html> while live v2 is open (CSS hides the Duo rail and nav), in Laptop pose and flat', () => {
    tabletop();
    const { unmount } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(playing(2_500))} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(true);
    unmount();
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(false);
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(true);
  });

  it('live v2 always takes the full-screen layout (both panes), without the Full screen choice; closing gives it back', () => {
    const { unmount } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null)} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-stage-full')).toBe(true);
    expect(document.querySelector('[data-bw-stage]')).toHaveClass('bw-stage-full');
    // The Full screen choice (system bars) is untouched.
    expect(localStorage.getItem('bw-stage-bar-hidden-v1')).toBeNull();
    unmount();
    expect(document.documentElement.hasAttribute('data-bw-stage-full')).toBe(false);
  });

  it('live v2 off: the app chrome and the pane layout stay as they were', () => {
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={controls(null, false)} onClose={vi.fn()} />);
    expect(document.documentElement.hasAttribute('data-bw-live-v2')).toBe(false);
    expect(document.documentElement.hasAttribute('data-bw-stage-full')).toBe(false);
    expect(document.querySelector('[data-bw-stage]')).not.toHaveClass('bw-stage-full');
  });
});
