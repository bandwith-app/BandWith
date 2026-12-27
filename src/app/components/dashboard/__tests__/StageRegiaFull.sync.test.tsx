/**
 * Release gate 12-03 (D3): in the stage manager's full screen, "Play in sync"
 * played the file but never started the shared playhead, so no line lit up
 * and no chord followed on any screen. Live's Play (counted in) did. Now the
 * full screen uses that same Play: the count-in and the playhead start for
 * the song shown, and the Regia's file follows the playhead.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles } from '../StageCountIn';
import type { CountInState } from '@/lib/countIn';
import type { PlayheadState } from '@/lib/playhead';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => localStorage.removeItem('bw-regia-full-v1'));
afterEach(() => {
  cleanup();
  __resetCountInStyles();
});

// A made-up New York set: the first two have a tempo and a file, the third neither.
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', key: 'A', bpm: 96, audio: 'sb://song-files/b/audio/1.mp3', lyrics: '[A]Lights on the [D]harbor' },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', key: 'D', bpm: 104, audio: 'sb://song-files/b/audio/2.mp3', lyrics: 'Low tide, slow ride' },
  { id: 'r3', songId: 's3', title: 'Coney Island Nights', key: 'E', audio: 'sb://song-files/b/audio/3.mp3', lyrics: 'Boardwalk in the rain' },
];

function live(head: PlayheadState | null = null, over: Partial<StageLiveControls> = {}) {
  const countIn = { state: null as CountInState | null, mine: false, offset: 0, set: vi.fn() };
  const playhead = { state: head, mine: !!head, offset: 0, set: vi.fn(), clientId: 'me' };
  const controls: StageLiveControls = {
    index: 0,
    select: vi.fn(),
    go: vi.fn(),
    following: true,
    setFollowing: vi.fn(),
    leaderSeen: true,
    connected: true,
    isLeader: true,
    canReorder: true,
    move: vi.fn(),
    saveState: 'idle',
    skipped: new Set(),
    canStrike: true,
    toggleSkip: vi.fn(),
    v2: true,
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn,
    playhead,
    ...over,
  };
  return { controls, countIn, playhead };
}

const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true,
    on: true,
    turnOn: vi.fn(),
    turnOff: vi.fn(),
    heldBy: null,
    lostTo: null,
    dismissLost: vi.fn(),
    readiness: { withAudio: 3, ready: 3, missing: 0, noAudio: 0 },
    downloading: null,
    cached: new Set(),
    audio: {},
    failed: [],
    retry: vi.fn(),
    nextPlayable: 1,
    checking: false,
    error: null,
   
    output: null,
    outputWarning: null,
    status: 'ready',
    positionMs: 0,
    durationMs: null,
    loadedId: null,
    nextIndex: 1,
    play: vi.fn(),
    toggle: vi.fn(),
    stop: vi.fn(),
    playExtra: vi.fn(),
    nowPlaying: null,
    ...over,
  }) as StageRegia;

const stage = (r: StageRegia, l: StageLiveControls) =>
  render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={l} regia={r} onClose={vi.fn()} />);
const layer = () => screen.getByRole('dialog', { name: 'Stage manager' });

describe('stage manager full screen, Live v2: Play in sync is Live\'s Play', () => {
  it('on the song shown: the count-in and the shared playhead start for it (the file follows the playhead)', () => {
    const { controls, countIn, playhead } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
    // The file starts on the playhead (useStageRegia's cue), not on its own clock.
    expect(r.play).not.toHaveBeenCalled();
  });

  it('on a cued song: everyone moves to it, then it is counted in', () => {
    const { controls, countIn, playhead } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(controls.select).toHaveBeenCalledWith(1);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ songId: 'r2', bpm: 104 }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r2' }));
    expect(r.play).not.toHaveBeenCalled();
  });

  it('a song with no tempo can\'t be counted in: its file plays alone, as before', () => {
    const { controls, countIn } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(countIn.set).not.toHaveBeenCalled();
    expect(r.play).toHaveBeenCalledWith(2);
  });

  it('while the band follows the song on the playhead, the big button stops it for everyone (as Live\'s Stop)', () => {
    const head = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
    const { controls, playhead } = live(head);
    const r = regia({ status: 'playing', loadedId: 'r1' });
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Stop the song for everyone' }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: false }));
    expect(r.toggle).not.toHaveBeenCalled();
  });

  it('one Stop at a time: the one to hold goes while the big button is Stop, and stays while it says "Loading…"', () => {
    const head = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
    stage(regia({ status: 'playing', loadedId: 'r1' }), live(head).controls);
    expect(within(layer()).getAllByRole('button', { name: /^Stop/ })).toHaveLength(1);
    cleanup();
    stage(regia({ status: 'loading', loadedId: 'r1' }), live(head).controls);
    expect(within(layer()).getByRole('button', { name: /^Stop · / })).toBeTruthy();
  });

  // The Duo as a laptop, seen Dec 27: Play pushed the words 84 px down.
  it('the count has its room before Play, as in Live: only for a song that is counted in', () => {
    stage(regia(), live(null).controls);
    expect(document.querySelectorAll('[data-countin-ahead]')).toHaveLength(1);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    expect(document.querySelector('[data-countin-ahead]')).toBeNull();
  });

  // Seen Dec 27: the words jumped 58 px on a computer when a song was cued, and back when it was sent.
  it('a song cued here has the same room over its words as the band\'s', () => {
    stage(regia(), live(null).controls);
    const words = () => layer().querySelector('[data-regia-song]')!;
    expect(words().querySelector('[data-count-room]')).toBeTruthy();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
    expect(layer().querySelector('[data-regia-cue]')).toBeTruthy();
    expect(words().querySelector('[data-count-room]')).toBeTruthy();
  });

  // The count-in strip has no Stop of its own while this one is on screen (StageCountIn).
  it('in the count-in its Stop is the count\'s, as Live\'s; not while it says "Loading…" and does nothing', () => {
    const head = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
    const { controls, countIn } = live(null);
    const { rerender } = stage(regia(), controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Play in sync' }));
    const started = countIn.set.mock.calls[0][0];
    rerender(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={{ ...controls, countIn: { ...countIn, state: started, mine: true } }} regia={regia()} onClose={vi.fn()} />);
    expect(within(layer()).getByRole('button', { name: 'Stop the count-in' })).toHaveAttribute('data-count-stop');
    cleanup();
    stage(regia({ status: 'loading', loadedId: 'r1' }), live(head).controls);
    expect(within(layer()).getByRole('button', { name: 'Loading…' })).not.toHaveAttribute('data-count-stop');
  });
});
