// The song page's count for whoever has no click on the right (every member): on Android it goes out as the recording does.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ files: [] as { ticks: { inMs: number; hz: number }[]; left: boolean; otherwise: () => void }[], stopped: 0, context: 0 }));
vi.mock('@/lib/audioOutput', () => ({ currentAudioOutput: async () => null, onAudioOutputChange: () => () => {} }));
vi.mock('@/lib/track/countRight', () => ({
  sayTicks: (ticks: { inMs: number; hz: number }[], left: boolean, otherwise: () => void) => {
    sent.files.push({ ticks, left, otherwise });
    return { at: [], stop: () => void sent.stopped++ };
  },
}));
vi.mock('@/lib/liveAudio', async (orig) => ({
  ...(await orig<typeof import('@/lib/liveAudio')>()),
  startAudioScheduler: () => {
    sent.context++;
    return () => void sent.context--;
  },
}));

import { useCountSound } from '../PracticeCountIn';
import type { CountInState } from '@/lib/countIn';
import { wallNow } from '@/lib/liveAudio';

const count = (bars: 1 | 2): CountInState => ({ seq: 1, from: 'me', on: true, songId: 's1', bpm: 120, time: '4/4', groups: null, bars, pickup: 0, style: 'up', startAt: wallNow() + 1500 });
let state: CountInState;
const on = (agent: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S931U) Chrome/130 Mobile Safari/537.36';

beforeEach(() => {
  Object.assign(sent, { files: [], stopped: 0, context: 0 });
  state = count(1);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a member’s count-in on the song page', () => {
  it.each([[1, 4], [2, 6]] as const)('Android, %i bar(s): one file, heard on both sides, nothing on the one', (bars, beats) => {
    on(ANDROID);
    const view = renderHook(({ state }) => useCountSound(state), { initialProps: { state: count(bars) as CountInState | null } });
    expect(sent.context).toBe(0);
    expect(sent.files).toHaveLength(1);
    const { ticks, left } = sent.files[0];
    expect(left).toBe(true);
    expect(ticks).toHaveLength(beats);
    expect(ticks[0].inMs).toBeGreaterThan(1300);
    expect(ticks[0].hz).toBeGreaterThan(ticks[1].hz);
    act(() => view.rerender({ state: null }));
    expect(sent.stopped).toBe(1);
  });

  it('Android, a player that won’t play: Web Audio, stopped with the count', () => {
    on(ANDROID);
    const view = renderHook(() => useCountSound(state));
    sent.files[0].otherwise();
    expect(sent.context).toBe(1);
    view.unmount();
    expect(sent.context).toBe(0);
  });

  it('heard on the right already: nothing here', () => {
    on(ANDROID);
    renderHook(() => useCountSound(state, true));
    expect(sent.files).toHaveLength(0);
  });

  it('iPhone, iPad and computers: Web Audio, as before', () => {
    on('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    renderHook(() => useCountSound(state));
    expect(sent.files).toHaveLength(0);
    expect(sent.context).toBe(1);
  });
});
