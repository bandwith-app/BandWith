// Android: the count, the track and the digits at bar 1, on the song page and in Live, on quick and slow phones.
import React from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/audioOutput', () => ({ currentAudioOutput: async () => ({ kind: 'speaker', name: '' }), onAudioOutputChange: () => () => {} }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageCountInOverlay, useCountInUi } from '../StageCountIn';
import { countInPlan, type CountInState } from '@/lib/countIn';
import { __resetCountInPrefs, COUNTIN_PREFS_KEY } from '@/lib/countInPrefs';
import { __resetLiveAudio, wallNow } from '@/lib/liveAudio';
import { countRight, learnStarts, stopCount } from '@/lib/track/countRight';
import { followStartOutput, startLead } from '@/lib/trackLead';
import { countLead, measureStart, remember, settle, startsOn } from '@/lib/trackStart';

const PRESS_TO_FIRST = 700;
const DOWNBEAT = 1191;

type Fake = HTMLMediaElement & { told: number | null; rates: number[]; file?: ArrayBuffer; freed: boolean };
/** A player: heard `late` ms after play(), then its position moves at its playbackRate. */
function element(late: number): Fake {
  const el = new EventTarget() as Fake;
  let rate = 1;
  let pos = 0;
  let from = 0;
  const now = () => {
    const t = performance.now();
    if (el.told != null && !el.paused) pos += (Math.max(0, t - Math.max(from, el.told + late)) * rate) / 1000;
    from = t;
    return pos;
  };
  Object.assign(el, {
    told: null,
    rates: [],
    freed: false,
    paused: true,
    ended: false,
    load() {},
    removeAttribute: () => void (el.freed = true),
    pause: () => Object.assign(el, { paused: true }),
    play: async () => {
      from = performance.now();
      el.told = from;
      Object.assign(el, { paused: false });
    },
  });
  Object.defineProperty(el, 'currentTime', { get: now });
  Object.defineProperty(el, 'playbackRate', {
    get: () => rate,
    set: (r: number) => {
      now();
      rate = r;
      if (r !== 1) el.rates.push(r);
    },
  });
  return el;
}

let lag = 0;
let players: Fake[] = [];

/** When the first tick of the count's file is heard (performance.now). */
function firstTick(): number {
  const p = [...players].reverse().find((x) => x.file && x.told != null && firstIn(x.file) != null)!;
  return p.told! + lag + firstIn(p.file!)!;
}
function firstIn(file: ArrayBuffer): number | null {
  const v = new DataView(file);
  for (let i = 0; 44 + i * 4 + 4 <= v.byteLength; i++) if (Math.abs(v.getInt16(46 + i * 4, true)) > 300) return (i / v.getUint32(24, true)) * 1000;
  return null;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(COUNTIN_PREFS_KEY, JSON.stringify({ sound: 'click', speaker: true }));
  __resetCountInPrefs();
  __resetLiveAudio();
  players = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome');
  const files = new Map<string, ArrayBuffer>();
  URL.createObjectURL = vi.fn((b: Blob) => {
    const url = `blob:${files.size}`;
    files.set(url, (b as Blob & { bytes: ArrayBuffer }).bytes);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('Audio', function () {
    const el = element(lag);
    Object.defineProperty(el, 'src', {
      set: (url: string) => {
        el.file = files.get(url);
        queueMicrotask(() => el.dispatchEvent(new Event('canplay')));
      },
    });
    players.push(el);
    return el;
  });
  startsOn('speaker:');
});
afterEach(() => {
  cleanup();
  stopCount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

type Page = 'song' | 'live';
interface Shape {
  page: Page;
  bars: 1 | 2;
  bpm: number;
}

/** The screen opens, and nobody presses anything for a while. */
async function open(page: Page) {
  if (page === 'live') renderHook(() => useCountInUi({ song: null, isLeader: false }));
  else {
    followStartOutput();
    learnStarts();
  }
  await pass(4000);
}

/** One counted Play, as the song page or the Regia does it. Each figure: ms after its moment at bar 1. */
async function play({ page, bars, bpm }: Shape) {
  players = [];
  const beat = 60_000 / bpm;
  let view: ReturnType<typeof render> | null = null;
  let bar1: number;
  let first: number;
  if (page === 'song') {
    first = performance.now() + PRESS_TO_FIRST;
    bar1 = first + 4 * bars * beat;
    countRight(Array.from({ length: 4 * bars }, (_, i) => ({ inMs: PRESS_TO_FIRST + i * beat, one: i % 4 === 0 })), 1);
  } else {
    const state: CountInState = { seq: players.length + bars, from: 'leader', on: true, songId: 's1', bpm, time: '4/4', groups: null, bars, pickup: 0, style: 'up', startAt: wallNow() + PRESS_TO_FIRST };
    const plan = countInPlan(state);
    first = state.startAt + plan.events[0].at - performance.timeOrigin;
    bar1 = state.startAt + plan.endAt - performance.timeOrigin;
    view = render(<StageCountInOverlay state={state} offset={0} accent="#fff" canStop onStop={() => {}} />);
  }
  const fileAt = bar1 - DOWNBEAT;
  const asked = await startLead();
  const lead = Math.min(asked, Math.max(0, fileAt - performance.now()));
  const track = element(lag);
  await pass(Math.max(0, fileAt - lead - performance.now()));
  const measured = measureStart(track);
  await track.play();
  void settle(track, lead, measured);
  await pass(bar1 - performance.now() + 6000);
  const out = {
    // The digits run on the clock: bar 1 is theirs by definition.
    count: firstTick() + (bar1 - first) - bar1,
    track: performance.now() + (DOWNBEAT - track.currentTime * 1000) - bar1,
    rates: track.rates,
  };
  view?.unmount();
  stopCount();
  return out;
}

const KNOWN = {
  none: () => {},
  'one cold': () => remember(350),
  three: () => [lag, lag, lag].forEach((ms) => remember(ms)),
};
const cases = [30, 100, 208, 350].flatMap((ms) =>
  (Object.keys(KNOWN) as (keyof typeof KNOWN)[]).flatMap((known) =>
    ([1, 2] as const).flatMap((bars) => [70, 180].flatMap((bpm) => (['song', 'live'] as const).map((page) => ({ ms, known, bars, bpm, page })))),
  ),
);

describe('a counted Play on Android, bar 1', () => {
  it.each(cases)('$page, start $ms ms, known $known, $bars bar(s) at $bpm', async ({ ms, known, ...shape }) => {
    lag = ms;
    KNOWN[known]();
    await open(shape.page);
    for (const n of [1, 2]) {
      const got = await play(shape);
      expect(Math.abs(got.count), `count, Play ${n}`).toBeLessThan(20);
      expect(Math.abs(got.track), `track, Play ${n}`).toBeLessThan(20);
      expect(got.rates, `speed, Play ${n}`).toEqual([]);
    }
  });

  // Play before anything could be learnt: the count may be behind the digits, never apart from the track.
  it.each((['song', 'live'] as const).flatMap((page) => [30, 208, 350].map((ms) => ({ page, ms }))))('$page, start $ms ms, pressed at once: count and track together', async ({ page, ms }) => {
    lag = ms;
    const got = await play({ page, bars: 2, bpm: 120 });
    expect(Math.abs(got.count - got.track)).toBeLessThan(15);
    expect(got.rates).toEqual([]);
  });

  it('an early count never drags the track off the clock', async () => {
    lag = 30;
    remember(350);
    const got = await play({ page: 'song', bars: 2, bpm: 120 });
    expect(got.count).toBeGreaterThan(-90);
    expect(Math.abs(got.track)).toBeLessThan(25);
  });

  it('Stop ends the count’s file, frees its player, and lends the next start nothing', async () => {
    lag = 208;
    countRight([{ inMs: 700, one: true }, { inMs: 1200, one: false }], 1);
    await pass(800);
    const said = players[players.length - 1];
    expect(said.paused).toBe(false);
    expect(countLead()).toBe(0);
    stopCount();
    expect(said.paused).toBe(true);
    expect(said.freed).toBe(true);
    expect(countLead()).toBeNull();
  });
});
