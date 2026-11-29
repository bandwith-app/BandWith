import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { HIDE_HIGHLIGHT_KEY, SYNC_CONFIRM_MS, SYNC_PRESS_MS } from '../StageFollow';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'chords');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Live v2, plan L2 (O1). 4/4 at 120: a bar is 2 s, a beat 0.5 s.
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
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on tight';
const songs: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics, chart }];

const playing = (ms: number, from = 'leader-phone'): PlayheadState => startPlayhead({ from, songId: 'r1', bpm: 120, startAt: nowMs() - ms });

const controls = (state: PlayheadState | null, isLeader: boolean, set: (s: PlayheadState) => void = vi.fn()): StageLiveControls => ({
  v2: true,
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: isLeader, offset: 0, set, clientId: isLeader ? 'leader-phone' : 'member-phone' },
});

const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};
const stage = (c: StageLiveControls) => render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={songs} live={c} onClose={vi.fn()} />);

function Leader({ initial, onSet }: { initial: PlayheadState; onSet: (s: PlayheadState) => void }) {
  const [state, setState] = useState<PlayheadState | null>(initial);
  return (
    <StageMode
      title="Friday at the Bowery"
      dateLabel="Fri 27 Nov"
      steps={[]}
      songs={songs}
      live={controls(state, true, (s) => {
        onSet(s);
        setState(s);
      })}
      onClose={vi.fn()}
    />
  );
}

describe('live v2: one Follow', () => {
  it('a member follows the position with no second switch: the highlight is on by default', () => {
    stage(controls(playing(2_500), false));
    openSong();
    expect(screen.queryByRole('switch', { name: 'Follow the tempo' })).toBeNull();
    // Live v2: it sits in the Options sheet.
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('switch', { name: /^Moving highlight/ })).toHaveAttribute('aria-checked', 'true');
    expect(document.querySelector('[data-line="0:0"]')?.hasAttribute('data-follow-now')).toBe(true);
  });

  it('"Moving highlight" off on this device: static lyrics, remembered', () => {
    stage(controls(playing(2_500), false));
    openSong();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('switch', { name: /^Moving highlight/ }));
    expect(localStorage.getItem(HIDE_HIGHLIGHT_KEY)).toBe('1');
    expect(document.querySelector('[data-follow-now]')).toBeNull();
  });
});

describe('live v2: Sync here (the leader)', () => {
  it('a plain tap on a line moves nobody (accidental taps did)', () => {
    const sent: PlayheadState[] = [];
    render(<Leader initial={playing(2_500)} onSet={(s) => sent.push(s)} />);
    openSong();
    fireEvent.click(document.querySelector('[data-line="1:1"]')!);
    expect(sent).toHaveLength(0);
  });

  it('a long-press asks first: "Sync the band here" moves everyone, on the beat nearest the confirm', () => {
    const sent: PlayheadState[] = [];
    render(<Leader initial={playing(2_620)} onSet={(s) => sent.push(s)} />);
    openSong();
    const line = document.querySelector('[data-line="1:1"]')!;
    fireEvent.pointerDown(line, { clientX: 10, clientY: 10 });
    act(() => vi.advanceTimersByTime(SYNC_PRESS_MS + 10));
    // Nothing moves yet: the line is marked and the leader confirms.
    expect(sent).toHaveLength(0);
    expect(line).toHaveAttribute('data-sync-pending');
    const ask = screen.getByRole('alertdialog', { name: 'Sync the band here?' });
    // The click that ends the press does nothing more.
    fireEvent.pointerUp(line);
    fireEvent.click(line);
    expect(sent).toHaveLength(0);
    act(() => vi.advanceTimersByTime(700));
    fireEvent.click(within(ask).getByRole('button', { name: 'Sync the band here' }));
    const confirmedAt = nowMs();
    expect(sent).toHaveLength(1);
    // "Hold on tight": the chorus' second line, bar 6 (index 5).
    expect(sent[0]).toMatchObject({ on: true, bar: 5 });
    // On the running beat grid (beats every 500 ms from the song's start), the one nearest the confirm.
    const grid = playing(2_620 + SYNC_PRESS_MS + 10 + 700).startAt;
    expect(((sent[0].startAt - grid) % 500 + 500) % 500).toBeCloseTo(0, 3);
    expect(Math.abs(sent[0].startAt - confirmedAt)).toBeLessThanOrEqual(250);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(line).not.toHaveAttribute('data-sync-pending');
  });

  it('Cancel (or waiting) leaves the band where it is', () => {
    const sent: PlayheadState[] = [];
    render(<Leader initial={playing(2_620)} onSet={(s) => sent.push(s)} />);
    openSong();
    const line = document.querySelector('[data-line="1:1"]')!;
    fireEvent.pointerDown(line, { clientX: 10, clientY: 10 });
    act(() => vi.advanceTimersByTime(SYNC_PRESS_MS + 10));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(line).not.toHaveAttribute('data-sync-pending');
    fireEvent.pointerDown(line, { clientX: 10, clientY: 10 });
    act(() => vi.advanceTimersByTime(SYNC_PRESS_MS + 10));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(SYNC_CONFIRM_MS + 10));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('moving the finger (a scroll) cancels it', () => {
    const sent: PlayheadState[] = [];
    render(<Leader initial={playing(2_500)} onSet={(s) => sent.push(s)} />);
    openSong();
    const line = document.querySelector('[data-line="1:1"]')!;
    fireEvent.pointerDown(line, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(line, { clientX: 10, clientY: 40 });
    act(() => vi.advanceTimersByTime(SYNC_PRESS_MS + 10));
    expect(sent).toHaveLength(0);
  });

  it('says how, while bar 1 is coming', () => {
    render(<Leader initial={playing(-3_000)} onSet={vi.fn()} />);
    openSong();
    expect(screen.getByText('Long-press a bar, line or section: Sync here moves everyone there, on the beat.')).toBeInTheDocument();
  });

  it('members never sync anyone', () => {
    const set = vi.fn();
    stage(controls(playing(2_500), false, set));
    openSong();
    fireEvent.pointerDown(document.querySelector('[data-line="1:1"]')!, { clientX: 1, clientY: 1 });
    act(() => vi.advanceTimersByTime(SYNC_PRESS_MS + 10));
    expect(set).not.toHaveBeenCalled();
  });
});

describe('live v2: tap tempo (the leader)', () => {
  it('four taps on the beat set the band\'s BPM; the count of taps left is said', () => {
    const sent: PlayheadState[] = [];
    render(<Leader initial={playing(2_500)} onSet={(s) => sent.push(s)} />);
    openSong();
    // Live v2: off the song, in Options.
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const button = () => screen.getAllByRole('button').find((b) => b.hasAttribute('data-tap-tempo'))!;
    expect(button()).toHaveTextContent('Tap tempo');
    fireEvent.click(button());
    expect(button()).toHaveTextContent('Tap 3 more');
    for (let i = 0; i < 3; i++) {
      act(() => vi.advanceTimersByTime(480));
      fireEvent.click(button());
    }
    expect(sent).toHaveLength(1);
    expect(sent[0].bpm).toBe(125);
    expect(button()).toHaveTextContent('125 BPM');
  });
});
