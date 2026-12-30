import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { FOLLOW_TEMPO_KEY, HIDE_HIGHLIGHT_KEY } from '../StageFollow';

// Live v2 opens on the song; without v2 the Setlist tabs do.
const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const jsdomSize = { w: window.innerWidth, h: window.innerHeight };
const size = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};
afterEach(() => {
  cleanup();
  size(jsdomSize.w, jsdomSize.h);
});
beforeEach(() => {
  // A phone: the strip (wide screens have the rail, StageMode.v2ui.test.tsx).
  size(390, 844);
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'chords');
  localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
});

// Live v2, plan L5. 4/4 at 120: a bar is 2 s. Verse 8 bars + Chorus 4 = 12 bars.
const bars = (n: number, c: string) => Array.from({ length: n }, () => ({ chords: [c] }));
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: bars(8, 'C') },
    { label: 'Chorus', bars: bars(4, 'F') },
  ],
};
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, chart },
  { id: 'r2', songId: 's2', title: 'Superstition', bpm: 100, lyrics: 'Neon on the corner' },
  {
    id: 'r3',
    songId: 's3',
    title: 'Valerie',
    key: 'Eb',
    ownKey: 'E',
    bpm: 112,
    lyrics: 'Rain on the rooftop, late',
    startCue: { who: { instrument: 'Drums' }, how: 'drum_fill', bars: 1 },
    // As the song is written, like its chords: said in the key of this setlist.
    setlistStartCue: { first: 'E' },
  },
];

const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

const live = (state: PlayheadState | null, v2: boolean, skipped = new Set<string>()): StageLiveControls => ({
  v2,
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
  skipped,
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: false, offset: 0, set: vi.fn(), clientId: 'member-phone' },
});

const crew = [
  { userId: 'u-me', name: 'Sam', instrument: 'Drums' },
  { userId: 'u-2', name: 'Alex', instrument: 'Bass' },
];

const stage = (l: StageLiveControls, me = 'u-me') => {
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={l} crew={crew} currentUserId={me} onClose={vi.fn()} />);
  openSong();
};

describe('Stage mode, live v2: setlist awareness (plan L5)', () => {
  it('the thin line: where we are and what comes next; struck songs are skipped and keep their number', () => {
    stage(live(null, true));
    expect(screen.getByRole('button', { name: '01/03 Canal Street. Next: Superstition. Open the setlist' })).toBeTruthy();
    cleanup();
    stage(live(null, true, new Set(['r2'])));
    expect(screen.getByRole('button', { name: '01/03 Canal Street. Next: Valerie. Open the setlist' })).toBeTruthy();
    // The leader's tablet and the member's phone, after a skipped song: one number.
    const at = (w: number, h: number) => {
      cleanup();
      size(w, h);
      stage({ ...live(null, true, new Set(['r2'])), index: 2 });
      return screen.getAllByRole('button', { name: /Open the setlist$/ })[0].getAttribute('aria-label');
    };
    expect(at(390, 844)).toMatch(/^03\/03 Valerie/);
    expect(at(1024, 768)).toMatch(/^03\/03 Valerie/);
  });

  it('a tap on the line opens the setlist (following goes on)', () => {
    const l = live(null, true);
    stage(l);
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }));
    expect(screen.getByRole('tablist', { name: 'Setlist' }).querySelector('[aria-selected="true"]')?.textContent).toMatch(/Setlist/);
    expect(l.setFollowing).not.toHaveBeenCalled();
  });

  it('Up next shows only in the last 8 bars, with key, BPM and the start cue (mine highlighted)', () => {
    const skipped = new Set(['r2']);
    stage(live(playing(1_000), true, skipped));
    expect(document.querySelector('[data-up-next]')).toBeNull();
    cleanup();
    // Bar 5 of 12: 8 bars to go.
    stage(live(playing(8_100), true, skipped));
    const card = document.querySelector('[data-up-next]') as HTMLElement;
    expect(card).not.toBeNull();
    // The strip names the song: the card is one compact row, no second title.
    expect(card.textContent).not.toContain('Valerie');
    expect(card).toHaveAttribute('aria-label', 'Up next: Valerie');
    expect(card.textContent).toContain('112 BPM');
    // This setlist plays it a semitone down.
    expect(card.querySelector('[data-moved="-1"]')!.textContent).toContain('E♭ \u22121');
    expect(card.textContent).toContain('Key E♭');
    expect(card.textContent).toContain('You start: drum fill · on E♭ · 1 bar');
    expect(card.querySelector('[data-cue-mine]')).not.toBeNull();
    cleanup();
    // Not me: named by instrument.
    stage(live(playing(8_100), true, skipped), 'u-2');
    expect(document.querySelector('[data-up-next]')?.textContent).toContain('Drums starts: drum fill · on E♭ · 1 bar');
  });

  it('Follow the tempo off on this phone: no room is kept for a card that never comes', () => {
    localStorage.setItem(HIDE_HIGHLIGHT_KEY, '1');
    stage(live(playing(8_100), true, new Set(['r2'])));
    expect(document.querySelector('[data-up-next-room]')).toBeNull();
    expect(document.querySelector('[data-up-next]')).toBeNull();
  });

  it('the last song played out: "End of the setlist", with Exit live', () => {
    // Superstition and Valerie struck: Canal Street (12 bars, 24 s) is the last song.
    const skipped = new Set(['r2', 'r3']);
    const onClose = vi.fn();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={live(playing(10_000), true, skipped)} crew={crew} currentUserId="u-me" onClose={onClose} />);
    openSong();
    expect(document.querySelector('[data-v2-set-end]')).toBeNull();
    cleanup();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={live(playing(30_000), true, skipped)} crew={crew} currentUserId="u-me" onClose={onClose} />);
    openSong();
    const end = document.querySelector('[data-v2-set-end]') as HTMLElement;
    expect(end).not.toBeNull();
    expect(end).toHaveTextContent('End of the setlist');
    expect(end).toHaveTextContent('1 song played');
    fireEvent.click(within(end).getByRole('button', { name: 'Exit Live' }));
    expect(onClose).toHaveBeenCalled();
    cleanup();
    // Not the last song: no end card when it is over.
    stage(live(playing(30_000), true));
    expect(document.querySelector('[data-v2-set-end]')).toBeNull();
  });

  // Second walk, 2-E E3: one song played of eleven, and it said "11 songs played".
  it('"songs played" only when this phone saw every one of them played to its end', () => {
    const two = [songs[0], { ...songs[0], id: 'r4', songId: 's4', title: 'Bay Ridge' }];
    const skipped = new Set<string>();
    const at = (index: number, ms: number) => (
      <StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={two} live={{ ...live({ ...playing(ms), songId: two[index].id! }, true, skipped), index }} crew={crew} currentUserId="u-me" onClose={vi.fn()} />
    );
    // Straight to the last one: how many were played, nobody can say.
    render(at(1, 30_000));
    expect(document.querySelector('[data-v2-set-end]')).toHaveTextContent('End of the setlist');
    expect(document.querySelector('[data-v2-set-end]')).not.toHaveTextContent('played');
    cleanup();
    // The first one left half way: not certain either.
    const half = render(at(0, 6_000));
    half.rerender(at(1, 30_000));
    expect(document.querySelector('[data-v2-set-end]')).not.toHaveTextContent('played');
    cleanup();
    const all = render(at(0, 30_000));
    all.rerender(at(1, 6_000));
    all.rerender(at(1, 30_000));
    expect(document.querySelector('[data-v2-set-end]')).toHaveTextContent('2 songs played');
  });

  it('who leads, at the end of the setlist: nothing to stop, one action; while its track still sounds, Stop first and a plain Exit Live', () => {
    const skipped = new Set(['r2', 'r3']);
    const show = (regia?: any) =>
      render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={{ ...live(playing(30_000), true, skipped), isLeader: true }} regia={regia} crew={crew} currentUserId="u-me" onClose={vi.fn()} />);
    const exit = () => within(document.querySelector('[data-v2-set-end]') as HTMLElement).getByRole('button', { name: 'Exit Live' });
    show();
    openSong();
    expect(document.querySelector('[data-v2-transport] [data-state]')).toHaveAttribute('data-state', 'leading');
    expect(screen.getByRole('button', { name: 'Stop · Hold to stop' })).toBeDisabled();
    expect(exit().style.backgroundColor).not.toBe('');
    cleanup();
    show({ on: false, status: 'idle', nowPlaying: { receivedAt: Date.now(), state: { seq: 1, from: 'desk', on: true, name: 'Dana', songId: 'r1', title: 'Canal Street', playing: true, positionMs: 30_000, durationMs: 60_000 } } });
    openSong();
    expect(document.querySelector('[data-v2-transport] [data-state]')).toHaveAttribute('data-state', 'going');
    expect(screen.getByRole('button', { name: 'Stop · Hold to stop' })).toBeEnabled();
    expect(exit().style.backgroundColor).toBe('');
  });

  it('the setlist: title, artist and key under it, the length at the right, “Up next” in words, the app’s own tabs', () => {
    const long = [{ ...songs[0], artist: 'June Calloway and the Harbor Lights', key: 'G', duration: '4:30' }, ...songs.slice(1)];
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={long} live={live(null, true)} crew={crew} currentUserId="u-me" onClose={vi.fn()} />);
    if (!screen.queryByRole('tab', { name: 'Setlist' })) fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Setlist' }));
    const length = document.querySelector('[data-row-length]')!;
    expect(length).toHaveTextContent('4:30');
    const line = document.querySelector('[data-artist-key]')!;
    // One place in every row, as in the stage manager's list: on the title's first line, at the right.
    expect(length.parentElement).toHaveTextContent(songs[0].title);
    expect(length.parentElement).toHaveClass('items-baseline', 'justify-between');
    expect(length.parentElement).not.toContainElement(line as HTMLElement);
    expect(length.closest('li')!.querySelectorAll('[data-row-length]')).toHaveLength(1);
    expect(screen.getAllByText('Up next')).toHaveLength(1);
    expect(screen.getByText('Up next').closest('li')).toHaveTextContent(songs[1].title);
    expect(document.querySelector('[data-bw-stage] li [class*="line-clamp"]')).toBeNull();
    expect(line).not.toHaveTextContent('4:30');
    expect(line.querySelector('.inline-block')).toHaveTextContent('Lights · G');
    expect(screen.getByRole('tab', { name: 'Setlist' })).toHaveClass('bg-surface-inverse');
    expect(screen.getByRole('tablist', { name: 'Setlist' }).closest('.dark')).not.toBeNull();
  });

  it('off (live_v2 false): no line, no card', () => {
    stage(live(playing(8_100), false));
    expect(screen.queryByRole('button', { name: /Open the setlist$/ })).toBeNull();
    expect(document.querySelector('[data-up-next]')).toBeNull();
  });
});
