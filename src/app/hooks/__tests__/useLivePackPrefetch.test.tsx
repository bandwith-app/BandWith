import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ runs: [] as Array<{ force?: string[]; events?: Array<{ eventId: string; date: string; status?: string }> }>, profileAuto: null as boolean | null }));
// getPlatform too: without it the flags can't be read and stay at their default (on).
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } }));
vi.mock('@/lib/appResume', () => ({ onAppResume: () => () => undefined }));
const night = vi.hoisted(() => ({ asks: 0 }));
vi.mock('@/lib/livePackStore', () => ({
  askTonight: async () => void night.asks++,
  runLivePackPrefetch: async (a: { force?: string[]; events?: Array<{ eventId: string; date: string; status?: string }> }) => {
    h.runs.push(a.force ? { force: a.force } : { events: a.events });
    return 0;
  },
}));
const wifi = vi.hoisted(() => ({ change: null as null | (() => void) }));
vi.mock('@/lib/connection', () => ({ notOnWifi: () => false, onConnectionChange: (fn: () => void) => ((wifi.change = fn), () => undefined) }));
vi.mock('@/lib/livePackStatus', () => ({
  readProfileAuto: async () => h.profileAuto,
  saveProfileChoice: async () => undefined,
}));

import { prefetchListFrom, useLivePackPrefetch } from '../useLivePackPrefetch';
import { isTonight, LIVE_PACK_REFRESH_EVENT } from '@/lib/livePack';
import { readChoice } from '@/lib/livePackConsent';
import { __resetAppFlagsForTest, __setAppFlagsForTest, isFlagOn } from '@/lib/appFlags';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  h.runs = [];
  h.profileAuto = null;
  __resetAppFlagsForTest(null);
});
// Unmount each test's hook: its listeners would answer the next test's events.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useLivePackPrefetch', () => {
  it('a silent push refreshes the event it names at once', async () => {
    renderHook(() => useLivePackPrefetch([], 'u-1', ['b-1']));
    act(() => {
      window.dispatchEvent(new CustomEvent(LIVE_PACK_REFRESH_EVENT, { detail: { eventId: 'ev-9' } }));
    });
    expect(h.runs).toContainEqual({ force: ['ev-9'] });
  });

  // Codex review 12-13 A1/A11 (review of #553).
  it('a quote confirmed (only its status changes) runs the prefetch again at once', async () => {
    const quote = { eventId: 'ev-1', band_id: 'b-1', setlistId: 's-1', date: '2099-01-10', eventType: 'wedding', status: 'QUOTE' };
    const { rerender } = renderHook(({ list }) => useLivePackPrefetch(list, 'u-1', ['b-1']), { initialProps: { list: [quote] } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    const before = h.runs.length;
    rerender({ list: [{ ...quote, status: 'CONFIRMED' }] });
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    expect(h.runs.length).toBeGreaterThan(before);
    expect(h.runs[h.runs.length - 1].events?.[0]?.status).toBe('CONFIRMED');
  });

  it('a repeating rehearsal is read on the day of the run (next date still on)', () => {
    const weekly = { eventId: 'r-1', band_id: 'b-1', setlistId: 's-1', date: '2026-12-07', eventType: 'rehearsal', status: 'REHEARSAL', is_recurring: true, recurrence_rule: { frequency: 'weekly' } };
    expect(prefetchListFrom([weekly], new Date(2026, 11, 13, 23, 0)).map((e) => e.date)).toEqual(['2026-12-14']);
    expect(prefetchListFrom([weekly], new Date(2026, 11, 15, 0, 5)).map((e) => e.date)).toEqual(['2026-12-21']);
  });

  it('past midnight, a repeating rehearsal still on is tonight’s: it goes on being asked about', () => {
    const late = { eventId: 'r-1', band_id: 'b-1', setlistId: 's-1', date: '2026-12-07', time: '22:00', endTime: '01:00', eventType: 'rehearsal', status: 'REHEARSAL', is_recurring: true, recurrence_rule: { frequency: 'weekly' } };
    const at = (h: number, m: number) => {
      const now = new Date(2026, 11, 15, h, m);
      return prefetchListFrom([late], now).map((e) => [e.date, isTonight({ event_date: e.date, start_time: late.time, end_time: late.endTime }, now)]);
    };
    expect(at(0, 40)).toEqual([['2026-12-14', true]]);
    expect(at(1, 5)).toEqual([['2026-12-21', false]]);
  });

  it('switched off: the silent push still reaches the store (it tidies a pack already here)', () => {
    __setAppFlagsForTest({ live_pack: false });
    renderHook(() => useLivePackPrefetch([], 'u-1', ['b-1']));
    act(() => {
      window.dispatchEvent(new CustomEvent(LIVE_PACK_REFRESH_EVENT, { detail: { eventId: 'ev-3' } }));
    });
    expect(isFlagOn('live_pack')).toBe(false);
    expect(h.runs).toContainEqual({ force: ['ev-3'] });
  });

  it('iOS native puts the id on the event itself', () => {
    renderHook(() => useLivePackPrefetch([], 'u-1', ['b-1']));
    const e = Object.assign(new Event(LIVE_PACK_REFRESH_EVENT), { eventId: 'ev-7' });
    act(() => {
      window.dispatchEvent(e);
    });
    expect(h.runs).toContainEqual({ force: ['ev-7'] });
  });

  it('"Wi-Fi only": back on Wi-Fi it runs again, with no need to open the app again', async () => {
    localStorage.setItem('bw-live-pack:u-1', JSON.stringify({ auto: true, events: [], wifiOnly: true }));
    renderHook(() => useLivePackPrefetch([], 'u-1', ['b-1']));
    const before = h.runs.length;
    act(() => wifi.change!());
    expect(h.runs.length).toBe(before + 1);
    // With the switch off the connection decides nothing.
    localStorage.setItem('bw-live-pack:u-1', JSON.stringify({ auto: true, events: [], wifiOnly: false }));
    act(() => wifi.change!());
    expect(h.runs.length).toBe(before + 1);
  });

  it('"keep it automatic" chosen on another device counts here', async () => {
    h.profileAuto = true;
    renderHook(() => useLivePackPrefetch([], 'u-2', null));
    await waitFor(() => expect(readChoice('u-2').auto).toBe(true));
  });

  it('in front all evening: tonight is looked at now and then, never in the background nor switched off', async () => {
    const show = (v: string) => {
      Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const minute = async () => {
      night.asks = 0;
      await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
      return night.asks;
    };
    try {
      renderHook(() => useLivePackPrefetch([], 'u-1', ['b-1']));
      expect(await minute()).toBe(4);
      show('hidden');
      expect(await minute()).toBe(0);
      show('visible');
      expect(await minute()).toBe(4);
      act(() => __setAppFlagsForTest({ live_pack: false }));
      expect(await minute()).toBe(0);
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  });
});
