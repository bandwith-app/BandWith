// The recording's own drums play before bar 1 (said in Track): the count-in shows its numbers and our
// click stays silent over them. Only when some phone really plays the file; every other count as it was.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';

const scheduler = vi.hoisted(() => vi.fn((_due: unknown) => () => {}));
vi.mock('@/lib/liveAudio', async (orig) => ({ ...(await orig<object>()), startAudioScheduler: scheduler }));
vi.mock('@/lib/appFlags', async (orig) => ({ ...(await orig<object>()), useFlag: () => true }));
vi.mock('@/lib/countInPrefs', async (orig) => ({ ...(await orig<object>()), countInAudible: () => true }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/countsIn', () => ({ getCountsIn: vi.fn(async () => 'app'), setCountsIn: vi.fn(async () => ({ error: null })) }));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn, StageCountInOverlay } from '../StageCountIn';
import { useCountSound } from '@/app/components/ui/PracticeCountIn';
import { COUNTIN_LEAD_MS, countInBleWire, parseCountInBle, parseCountInState, startCountIn, type CountInState } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  scheduler.mockClear();
  vi.useRealTimers();
  __resetCountsIn();
});

const url = 'https://cdn.example.com/b1/brooklyn.mp3';
const trackPlan = (over: object = {}) => ({
  v: 1, file: url, key: '', bpm: 120, segments: [{ at: 4000, bpm: 120 }], bar1: 4000, from: 'audio',
  ok: { grid: true, sections: true, lyrics: false }, sections: [{ name: 'Verse', bars: 8, lines: [] }], track: 1, click: 0.7, drums: true, ...over,
});
const song = (over: object = {}): StageSong => ({ id: 'r1', songId: 's1', title: 'Brooklyn Nights', bpm: 120, lyrics: 'Lights on the bridge', audio: url, backingTrack: true, firstDownbeatMs: 4000, trackPlan: trackPlan(), ...over });

/** The count the leader's Play sends. */
function played(of: StageSong, regia: Partial<StageRegia> | null): CountInState {
  const countIn = { state: null as CountInState | null, mine: false, offset: 0, set: vi.fn() };
  const l: StageLiveControls = {
    v2: true, index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
    isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(),
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() }, countIn,
    playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' },
  };
  render(
    <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={[of]} bandId="band-1" live={l} onClose={() => {}}
      {...(regia ? { regia: { on: false, status: 'idle', lostTo: null, nowPlaying: null, leadAsk: null, loadedId: null, ...regia } as unknown as StageRegia } : {})} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Play: count in the band, then the song starts' }));
  cleanup();
  return countIn.set.mock.calls[0][0] as CountInState;
}

describe('the recording’s own drums before bar 1', () => {
  it('a phone plays the file: counted as ever, marked quiet', () => {
    expect(played(song(), { anywhere: true })).toMatchObject({ on: true, quiet: true, quietFrom: 0 });
  });

  it('a fill shorter than the count: it is heard from the file’s start, the beats before click', () => {
    const short = song({ firstDownbeatMs: 1000, trackPlan: trackPlan({ bar1: 1000, segments: [{ at: 1000, bpm: 120 }] }) });
    expect(played(short, { anywhere: true })).toMatchObject({ quiet: true, quietFrom: 1000 });
  });

  it.each([
    ['no phone plays the file', song(), null],
    ['nothing said about drums', song({ trackPlan: trackPlan({ drums: undefined }) }), { anywhere: true }],
    ['the plan was made on another file', song({ trackPlan: trackPlan({ file: 'https://cdn.example.com/b1/old.mp3' }) }), { anywhere: true }],
    ['bar 1 is not confirmed', song({ trackPlan: trackPlan({ ok: { grid: false, sections: false, lyrics: false } }) }), { anywhere: true }],
    ['nothing comes before bar 1', song({ firstDownbeatMs: 0, trackPlan: trackPlan({ bar1: 0 }) }), { anywhere: true }],
  ])('%s: the click as ever', (_why, of, regia) => {
    expect(played(of, regia).quiet).toBeUndefined();
  });
});

const quietCount = (): CountInState => ({ ...startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: Date.now() }), quiet: true });

describe('a quiet count', () => {
  it('travels to the band, on the channel and over Bluetooth', () => {
    const s = quietCount();
    expect(parseCountInState(s)?.quiet).toBe(true);
    expect(parseCountInBle(countInBleWire(s))?.quiet).toBe(true);
    const later = { ...s, quietFrom: 1000 };
    expect(parseCountInState(later)?.quietFrom).toBe(1000);
    expect(parseCountInBle(countInBleWire(later))).toMatchObject({ quiet: true, quietFrom: 1000 });
    const loud = { ...s, quiet: undefined };
    expect(parseCountInState(loud)).not.toHaveProperty('quiet');
    expect(countInBleWire(loud)).not.toHaveProperty('m');
  });

  /** Live on a member's phone, a quiet count under way; `heard`: what the phone that plays has said. Returns the ticks our click lays. */
  const ticks = (heard: StageRegia['heard'] | undefined, quietFrom = 0, of = song()) => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const state = { ...startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: performance.timeOrigin + performance.now() }), quiet: true as const, quietFrom };
    const l: StageLiveControls = {
      v2: true, index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
      isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(),
      click: { state: null, mine: false, offset: 0, setOn: vi.fn() }, countIn: { state, mine: false, offset: 0, set: vi.fn() },
      playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' },
    };
    const view = (h: StageRegia['heard'] | undefined) => (
      <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={[of]} bandId="band-1" live={l} onClose={() => {}}
        regia={{ on: false, status: 'idle', lostTo: null, nowPlaying: null, leadAsk: null, loadedId: null, anywhere: !!h, heard: h ?? null } as unknown as StageRegia} />
    );
    const r = render(view(heard));
    const due = () => (scheduler.mock.calls[scheduler.mock.calls.length - 1][0] as (from: number, to: number) => { at: number }[])(0, 1e15).map((x) => Math.round(x.at - state.startAt));
    return { due, say: (h: StageRegia['heard'] | undefined) => r.rerender(view(h)), state };
  };
  const token = `${url}|4000`;
  const all = [0, 500, 1000, 1500, 2000];

  it.each([
    ['nobody has said it holds the file (none, not downloaded, offline, an older app)', undefined],
    ['the phone that plays is silenced, on another version or on the previous recording', { holds: null, playing: true }],
    ['it holds another file', { holds: `${url}?old|4000`, playing: true }],
  ])('in Live, %s: we click', (_why, heard) => {
    expect(ticks(heard).due()).toEqual(all);
  });

  it('in Live, the file sounding: the numbers, no click', () => {
    expect(ticks({ holds: token, playing: true }).due()).toEqual([]);
    expect(screen.getByTestId('countin-number')).toBeTruthy();
  });

  it('in Live, held ready but it never starts: the beats after its moment click', () => {
    expect(ticks({ holds: token, playing: false }).due()).toEqual([1000, 1500, 2000]);
  });

  it('in Live, a fill shorter than the count: the beats before the file click', () => {
    expect(ticks({ holds: token, playing: true }, 1000).due()).toEqual([0, 500]);
  });

  it('in Live, the playing phone silenced in the middle of the count: the rest click', () => {
    const t = ticks({ holds: token, playing: true });
    expect(t.due()).toEqual([]);
    t.say({ holds: null, playing: true });
    expect(t.due()).toEqual(all);
  });

  it.each([
    ['none', 'not there: we click', [0, 500, 1000, 1500, 2000]],
    ['playing', 'sounding: no click', []],
    ['ready', 'ready and not started: the beats after its moment click', [1000, 1500, 2000]],
  ] as const)('on the song page, the recording %s (%s)', (file, _why, want) => {
    const state = quietCount();
    renderHook(() => useCountSound(state, false, file));
    const due = scheduler.mock.calls[scheduler.mock.calls.length - 1][0] as (from: number, to: number) => { at: number }[];
    expect(due(0, 1e15).map((x) => Math.round(x.at - state.startAt))).toEqual(want);
  });
});
