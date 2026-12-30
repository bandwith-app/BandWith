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
    expect(played(song(), { anywhere: true })).toMatchObject({ on: true, quiet: true });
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
    const loud = { ...s, quiet: undefined };
    expect(parseCountInState(loud)).not.toHaveProperty('quiet');
    expect(countInBleWire(loud)).not.toHaveProperty('m');
  });

  it('in Live: the numbers, no click', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const state = { ...startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: performance.timeOrigin + performance.now() }), quiet: true as const };
    render(<StageCountInOverlay state={state} offset={0} accent="#000" canStop={false} onStop={vi.fn()} />);
    act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
    expect(screen.getByTestId('countin-number').textContent).toBe('1');
    expect(scheduler).not.toHaveBeenCalled();
  });

  it('on the song page: no click either', () => {
    renderHook(() => useCountSound(quietCount()));
    expect(scheduler).not.toHaveBeenCalled();
  });
});
