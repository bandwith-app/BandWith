import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { musicNow, playsUntil, useBandPlays } from '../bandPlays';
import { isTonight } from '../livePack';

const T = 1_800_000_000_000;
const off = { track: false, count: { state: null, offset: 0 }, playhead: { state: null, offset: 0 }, seconds: null };
const song = (over: object = {}, offset = 0) => ({ state: { on: true, startAt: T, speed: 1, hold: null, ...over } as never, offset });

describe('until when the band plays', () => {
  it('a song: its length, slower at a rehearsal’s speed, on this device’s clock', () => {
    expect(playsUntil({ ...off, playhead: song(), seconds: 200 })).toBe(T + 230_000);
    expect(playsUntil({ ...off, playhead: song({ speed: 0.5 }), seconds: 200 })).toBe(T + 430_000);
    expect(playsUntil({ ...off, playhead: song({}, 5000), seconds: 200 })).toBe(T + 225_000);
  });
  it('nobody pressed Stop: it is over all the same, also held on a part or with no length', () => {
    expect(playsUntil({ ...off, playhead: song() })).toBe(T + 6 * 60_000);
    expect(playsUntil({ ...off, playhead: song({ hold: [1, 2] }), seconds: 200 })).toBe(T + 15 * 60_000);
  });
  it('a count, a track, and neither', () => {
    expect(playsUntil({ ...off, count: { state: { on: true, startAt: T } as never, offset: 0 } })).toBe(T + 30_000);
    expect(playsUntil({ ...off, track: true })).toBe(Infinity);
    expect(playsUntil({ ...off, playhead: song({ on: false }) })).toBe(0);
  });
  it('said by the page Live is on, until it goes', () => {
    const live = renderHook(({ ends }) => useBandPlays(ends), { initialProps: { ends: T + 1000 } });
    // Another gig’s page, with no Live on it, says nothing.
    renderHook(() => useBandPlays(0));
    expect([musicNow(T), musicNow(T + 1000)]).toEqual([true, false]);
    live.unmount();
    expect(musicNow(T)).toBe(false);
  });
});

describe('tonight', () => {
  const on = (time: string, e: object) => isTonight({ event_date: '2026-12-26', ...e }, new Date(`2026-12-${time}:00`));
  it('from 6 hours before to the end, past midnight too', () => {
    const e = { start_time: '21:00', end_time: '01:30' };
    expect(['26T14:59', '26T15:00', '27T01:30', '27T01:31'].map((t) => on(t, e))).toEqual([false, true, true, false]);
  });
  it('with no end time: its day, and 4 hours at least; with no times: its day', () => {
    expect(['27T01:59', '27T02:01'].map((t) => on(t, { start_time: '22:00' }))).toEqual([true, false]);
    expect(['26T09:00', '27T00:30'].map((t) => on(t, {}))).toEqual([true, false]);
  });
});
