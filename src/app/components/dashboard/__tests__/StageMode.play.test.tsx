import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles } from '../StageCountIn';
import { NowPlayingStrip } from '../StageRegia';
import { countInPlan, type CountInState } from '@/lib/countIn';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import type { RegiaState } from '@/lib/stageRegia';
import { audioKey } from '@/lib/tempoMap';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetCountInStyles();
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', bpm: 120, lyrics: 'Down by the Hudson\nLights on the water' },
  { id: 'r2', songId: 's2', title: 'Crazy in Love', bpm: 99, backingTrack: true, lyrics: 'Uh oh' },
];

function live(over: Partial<StageLiveControls> = {}) {
  const countIn = { state: null as CountInState | null, mine: false, offset: 0, set: vi.fn() };
  const playhead = { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' };
  const controls: StageLiveControls = {
    index: 1,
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
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn,
    playhead,
    ...over,
  };
  return { controls, countIn, playhead };
}

const stage = (l: StageLiveControls, extra: Partial<React.ComponentProps<typeof StageMode>> = {}) =>
  render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={l} onClose={() => {}} {...extra} />);

describe('Live v2: one Play, always counted in (plan L4)', () => {
  it('without live v2 a backing-track song has no Count in (as today)', () => {
    stage(live().controls);
    expect(screen.queryByRole('button', { name: 'Count in the band' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Play: count in the band/ })).toBeNull();
  });

  it('with live v2 the leader gets Play on a backing-track song: the count-in, then the playhead on bar 1', () => {
    const { controls, countIn, playhead } = live({ v2: true });
    stage(controls);
    const play = screen.getByRole('button', { name: 'Play: count in the band, then the song starts' });
    expect(play).toHaveTextContent('Play');
    fireEvent.click(play);
    const sent = countIn.set.mock.calls[0][0] as CountInState;
    expect(sent).toMatchObject({ on: true, songId: 'r2', bpm: 99 });
    const head = playhead.set.mock.calls[0][0];
    expect(head).toMatchObject({ on: true, songId: 'r2', bpm: 99, bar: 0 });
    expect(head.startAt).toBe(sent.startAt + countInPlan(sent).endAt);
  });

  it('a long start before bar 1: heard whole when a phone plays the file, not waited for when none does (12-26)', () => {
    const long = [songs[0], { ...songs[1], bpm: 120, audio: 'https://cdn.example.com/b1/crazy.mp3', firstDownbeatMs: 20_000 }];
    const wait = (regia?: Partial<StageRegia>) => {
      const { controls, countIn } = live({ v2: true });
      const t = Date.now();
      stage(controls, { songs: long, ...(regia ? { regia: { on: false, status: 'idle', lostTo: null, nowPlaying: null, leadAsk: null, loadedId: null, ...regia } as unknown as StageRegia } : {}) });
      fireEvent.click(screen.getByRole('button', { name: 'Play: count in the band, then the song starts' }));
      cleanup();
      return (countIn.set.mock.calls[0][0] as CountInState).startAt - t;
    };
    expect(wait()).toBeLessThan(3_000);
    expect(wait({ anywhere: false })).toBeLessThan(3_000);
    expect(wait({ anywhere: true })).toBeGreaterThan(18_000);
  });

  it('a track whose tempo map starts slower (part T): the count-in at bar 1\'s tempo, the playhead at the song\'s BPM', () => {
    const url = 'https://cdn.example.com/b1/crazy.mp3';
    const tempoMap = { v: 1, audio: audioKey(url), source: 'midi', segments: [{ at: 0, bpm: 80 }, { at: 9_000, bpm: 99 }] };
    const { controls, countIn, playhead } = live({ v2: true });
    stage(controls, { songs: [songs[0], { ...songs[1], audio: url, tempoMap }] });
    expect(screen.getByText('Count-in · 80 BPM')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play: count in the band, then the song starts' }));
    expect(countIn.set.mock.calls[0][0]).toMatchObject({ bpm: 80 });
    expect(playhead.set.mock.calls[0][0]).toMatchObject({ bpm: 99, bar: 0 });
  });

  it('a click running on that song restarts with the count, at bar 1\'s tempo too (part T)', () => {
    const url = 'https://cdn.example.com/b1/crazy.mp3';
    const tempoMap = { v: 1, audio: audioKey(url), source: 'midi', segments: [{ at: 0, bpm: 80 }, { at: 9_000, bpm: 99 }] };
    const setOn = vi.fn();
    const click = { state: { seq: 1, from: 'me', on: true, bpm: 99, beats: 4, bars: null, startAt: 0, songId: 'r2' }, mine: true, offset: 0, setOn };
    const { controls, countIn } = live({ v2: true, click });
    stage(controls, { songs: [songs[0], { ...songs[1], audio: url, tempoMap }] });
    fireEvent.click(screen.getByRole('button', { name: 'Play: count in the band, then the song starts' }));
    expect(setOn).toHaveBeenCalledWith(true, expect.objectContaining({ bpm: 80, beats: 4, startAt: (countIn.set.mock.calls[0][0] as CountInState).startAt }));
  });

  it('the stage manager playing does not hide Play under live v2 (the audio follows the playhead)', () => {
    const regia = { on: false, status: 'idle', nowPlaying: { state: { playing: true, songId: 'r1' }, receivedAt: 0 } } as unknown as StageRegia;
    stage(live({ v2: true, index: 0 }).controls, { regia });
    expect(screen.getByRole('button', { name: 'Play: count in the band, then the song starts' })).toBeTruthy();
  });

  it('a member never gets Play', () => {
    stage(live({ v2: true, isLeader: false }).controls);
    expect(screen.queryByRole('button', { name: /^Play: count in the band/ })).toBeNull();
  });
});

describe('Now playing on the shared clock (plan L4)', () => {
  const base: RegiaState = { from: 'regia', seq: 1, songId: 'r1', playing: true, positionMs: 0, durationMs: 200_000, title: 'Harbor Lights' } as RegiaState;

  it('reads the time off the playhead clock when this phone knows it', () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const mine = performance.timeOrigin + performance.now();
    // The Regia's clock runs 10 s ahead of this phone; the file's 0 was 72 s ago on it.
    const state = { ...base, zeroAt: mine + 10_000 - 72_000, clock: 'leader' } as RegiaState;
    render(<NowPlayingStrip nowPlaying={{ state, receivedAt: Date.now() } as never} inView accent="#fff" clockOffset={10_000} />);
    expect(screen.getByRole('status')).toHaveTextContent('1:12');
  });

  it('without the shared clock it counts from when the state arrived (as before)', () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const state = { ...base, positionMs: 5_000, zeroAt: 1, clock: 'leader' } as RegiaState;
    render(<NowPlayingStrip nowPlaying={{ state, receivedAt: Date.now() } as never} inView accent="#fff" clockOffset={null} />);
    expect(screen.getByRole('status')).toHaveTextContent('0:05');
  });
});
