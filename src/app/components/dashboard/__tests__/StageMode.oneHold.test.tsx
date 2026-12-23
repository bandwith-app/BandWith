import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/personalLayer', () => ({
  addPersonalFile: vi.fn(),
  deletePersonalFile: vi.fn(),
  deletePersonalNote: vi.fn(),
  markMyNotesInfoSeen: vi.fn(),
  myNotesInfoSeen: () => true,
  savePersonalNote: vi.fn(),
  usePersonalLayer: () => ({ notes: [], files: [] }),
  useShowMyNotes: () => [true, vi.fn()] as const,
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { PersonalLayerSheets } from '@/app/components/songs/PersonalLayer';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { computePosture, updatePosture, SETTLE_MS } from '@/lib/posture';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  // The sheet lives outside React: closed, so the next test starts without it.
  const close = screen.queryByRole('dialog', { name: 'Note on this line' });
  if (close) fireEvent.click(within(close).getByRole('button', { name: 'Close' }));
  cleanup();
  act(() => updatePosture(computePosture({ viewport: { w: 393, h: 852 } })));
  vi.useRealTimers();
});

// A line held in Live is one press with one answer: the question that moves the band, or the note
// (Dec 22: "Note on this line" opened over "Sync the band here?"). 4/4 at 120: a bar is 2 s.
const one = (c: string) => ({ chords: [c] });
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: ['C', 'F', 'G', 'C'].map(one) },
    { label: 'Chorus', bars: ['F', 'G'].map(one) },
  ],
};
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on tight';
const TIMED: StageSong = { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics, chart };
/** No tempo and no chart: nothing says when a line comes. */
const UNTIMED: StageSong = { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', lyrics: '# Verse\nWalking down to Canal Street\n# Chorus\nHold on\nHold on tight' };

const playing = (ms = 2_500): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

/** The next song, with a line in the same place. */
const OTHER: StageSong = { ...TIMED, id: 'r2', songId: 's2', title: 'Rooftop' };
let changeSong = () => {};

function show({ head, leader = true, song = TIMED, kind }: { head: PlayheadState | null; leader?: boolean; song?: StageSong; kind?: 'gig' | 'rehearsal' }) {
  const set = vi.fn();
  const live = (index: number): StageLiveControls => ({
    v2: true,
    index,
    select: vi.fn(),
    go: vi.fn(),
    following: true,
    setFollowing: vi.fn(),
    leaderSeen: true,
    connected: true,
    isLeader: leader,
    canReorder: false,
    move: vi.fn(),
    saveState: 'idle',
    skipped: new Set(),
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    playhead: { state: head, mine: leader, offset: 0, set, clientId: leader ? 'leader-phone' : 'member-phone' },
  });
  const page = (index: number) => (
    <>
      <StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" kind={kind} steps={[]} songs={[song, OTHER]} bandId="b1" live={live(index)} onClose={vi.fn()} />
      <PersonalLayerSheets />
    </>
  );
  const { rerender } = render(page(0));
  changeSong = () => rerender(page(1));
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
  return set;
}

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const LINE = () => document.querySelector('[data-line="1:1"]')!;
/** Held for a good second, then let go. */
const hold = (el: Element = LINE()) => {
  fireEvent.pointerDown(el, { clientX: 10, clientY: 10, button: 0, isPrimary: true });
  wait(1_000);
  fireEvent.pointerUp(el);
  fireEvent.click(el);
  wait(50);
};
/** The Duo folded like a laptop: the song on the upright half, over the page. */
const fold = () => {
  act(() => updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' })));
  wait(SETTLE_MS);
};
const UP = () => document.querySelector('.bw-fold-display [data-line="1:1"]')!;
const note = () => screen.queryByRole('dialog', { name: 'Note on this line' });
const ask = () => screen.queryByRole('alertdialog');

describe('a line held in Live: one press, one answer', () => {
  it('the leader, the song playing: only the question that moves the band', () => {
    show({ head: playing() });
    hold();
    expect(ask()).toHaveAccessibleName('Sync the band here?');
    expect(note()).toBeNull();
  });

  it('the leader, the song paused (a rehearsal): only where to resume from', () => {
    show({ head: { ...playing(), on: false, paused: true, bar: 1 }, kind: 'rehearsal' });
    hold();
    expect(ask()).toHaveAccessibleName('Resume from here?');
    expect(note()).toBeNull();
  });

  it('the leader, the phone’s own long press (or a right click): the same, once', () => {
    show({ head: playing() });
    fireEvent.pointerDown(LINE(), { clientX: 10, clientY: 10, button: 0, isPrimary: true });
    wait(400);
    // Android says so itself, before our half second.
    fireEvent.contextMenu(LINE());
    expect(ask()).not.toBeNull();
    fireEvent.pointerCancel(LINE());
    fireEvent.click(within(ask()!).getByRole('button', { name: 'Cancel' }));
    wait(1_000);
    expect(ask()).toBeNull();
    expect(note()).toBeNull();
  });

  it('the leader, the song stopped: the note', () => {
    show({ head: { ...playing(), on: false } });
    hold();
    expect(note()).not.toBeNull();
    expect(ask()).toBeNull();
  });

  it('a member, the song playing: the note', () => {
    const set = show({ head: playing(), leader: false });
    hold();
    expect(note()).not.toBeNull();
    expect(ask()).toBeNull();
    expect(set).not.toHaveBeenCalled();
  });

  it('the leader, a song without times: the note, never nothing', () => {
    show({ head: { ...playing(), bpm: 120 }, song: UNTIMED });
    hold();
    expect(note()).not.toBeNull();
    expect(ask()).toBeNull();
  });

  it('a finger that moves is a scroll: neither', () => {
    show({ head: playing() });
    fireEvent.pointerDown(LINE(), { clientX: 10, clientY: 10, button: 0, isPrimary: true });
    fireEvent.pointerMove(LINE(), { clientX: 10, clientY: 40 });
    wait(1_000);
    expect(ask()).toBeNull();
    expect(note()).toBeNull();
  });

  it('the leader adds a note from Options while the song plays: tapped or held, the line is for the note', () => {
    show({ head: playing() });
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    wait(500);
    expect(screen.getAllByRole('button', { name: 'Add a note on this line' }).length).toBeGreaterThan(0);
    hold();
    expect(ask()).toBeNull();
    expect(note()).not.toBeNull();
  });

  it('a second right click on the same line answers too', () => {
    show({ head: playing() });
    const rightClick = () => {
      fireEvent.pointerDown(LINE(), { clientX: 10, clientY: 10, button: 2, pointerType: 'mouse', isPrimary: true });
      fireEvent.contextMenu(LINE());
    };
    rightClick();
    fireEvent.click(within(ask()!).getByRole('button', { name: 'Cancel' }));
    expect(ask()).toBeNull();
    rightClick();
    expect(ask()).not.toBeNull();
    expect(note()).toBeNull();
  });

  it('the song changes under the finger: nothing opens for the new one', () => {
    show({ head: { ...playing(), songId: 'r2' } });
    fireEvent.pointerDown(LINE(), { clientX: 10, clientY: 10, button: 0, isPrimary: true });
    wait(300);
    act(() => changeSong());
    wait(1_000);
    expect(ask()).toBeNull();
    expect(note()).toBeNull();
  });
});

describe('the Duo folded like a laptop: the same answers on the upright half', () => {
  it('a member, and the leader with the song stopped: the note', () => {
    fold();
    show({ head: playing(), leader: false });
    hold(UP());
    expect(note()).not.toBeNull();
    fireEvent.click(within(note()!).getByRole('button', { name: 'Close' }));
    cleanup();
    show({ head: { ...playing(), on: false } });
    hold(UP());
    expect(note()).not.toBeNull();
    expect(ask()).toBeNull();
  });

  it('the leader, the song playing: only the question', () => {
    fold();
    show({ head: playing() });
    hold(UP());
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(note()).toBeNull();
  });

  it('Options, Note: the song up there takes the note, with one bar that says so', () => {
    fold();
    show({ head: playing() });
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    wait(500);
    expect(screen.getAllByRole('status', { name: 'Adding a note' })).toHaveLength(1);
    fireEvent.click(UP().closest('[role="button"]')!);
    wait(50);
    expect(screen.getByRole('button', { name: 'Save note' })).toBeTruthy();
    expect(ask()).toBeNull();
  });
});
