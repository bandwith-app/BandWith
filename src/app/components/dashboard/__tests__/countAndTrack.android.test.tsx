// Android: the count, the track and the digits at bar 1, on the song page and in Live, on quick and slow phones.
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/audioOutput', () => ({ currentAudioOutput: async () => ({ kind: 'speaker', name: '' }), onAudioOutputChange: () => () => {} }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageCountInOverlay } from '../StageCountIn';
import { countInPlan, type CountInState } from '@/lib/countIn';
import { __resetCountInPrefs, COUNTIN_PREFS_KEY } from '@/lib/countInPrefs';
import { __resetLiveAudio, wallNow } from '@/lib/liveAudio';
import { countRight } from '@/lib/track/countRight';
import { startLead } from '@/lib/trackLead';
import { countNow, measureStart, remember, settle, startsOn } from '@/lib/trackStart';

const PRESS_TO_FIRST = 1500;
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
  // As a phone says it: for its first moments ahead of what is heard, then waiting for it (Samsung and the emulator, 12-29).
  const said = () => {
    const true_ = now();
    return el.told == null || el.paused ? true_ : Math.max(true_, Math.min(0.07, (performance.now() - el.told - 40) / 1000));
  };
  Object.defineProperty(el, 'currentTime', { get: said });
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

/** What the two kinds take to start on this phone, and how much each start is off from it. */
let lag = { count: 0, song: 0 };
let jitter = 0;
let turn = 0;
const off = () => jitter * [1, -1, 0.5, 0, -0.5, -1, 1, 0.25, -0.75][turn++ % 9];
let players: (Fake & { late?: number })[] = [];
let stop: () => void = () => {};

/** When the first tick of the count's file is heard (performance.now). */
function firstTick(): number {
  const p = [...players].reverse().find((x) => x.file && x.told != null && firstIn(x.file) != null)!;
  return p.told! + p.late! + firstIn(p.file!)!;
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
    const late = lag.count + off();
    const el = Object.assign(element(late), { late }) as Fake & { late?: number };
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
  stop();
  stop = () => {};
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
    stop = countRight(Array.from({ length: 4 * bars }, (_, i) => ({ inMs: PRESS_TO_FIRST + i * beat, one: i % 4 === 0 })), 1);
  } else {
    const state: CountInState = { seq: players.length + bars, from: 'leader', on: true, songId: 's1', bpm, time: '4/4', groups: null, bars, pickup: 0, style: 'up', startAt: wallNow() + PRESS_TO_FIRST };
    const plan = countInPlan(state);
    first = state.startAt + plan.events[0].at - performance.timeOrigin;
    bar1 = state.startAt + plan.endAt - performance.timeOrigin;
    view = render(<StageCountInOverlay state={state} offset={0} accent="#fff" canStop onStop={() => {}} />);
  }
  const fileAt = bar1 - DOWNBEAT;
  let lead: number | undefined;
  void startLead(fileAt - performance.now()).then((ms) => (lead = ms));
  while (lead == null) await pass(5);
  lead = Math.min(lead, fileAt - performance.now());
  const track = element(lag.song + off());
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
  stop();
  return out;
}

/** What is known of the output before the first of the three Plays. */
const KNOWN = {
  none: () => {},
  // One Play so far, its first sound (the count) a cold one.
  'one cold': () => {
    remember(350, undefined, 'count');
    remember(lag.song);
  },
  three: () => {
    for (let i = 0; i < 3; i++) {
      remember(lag.count, undefined, 'count');
      remember(lag.song);
    }
  },
};
const PHONES = [
  [30, 30],
  [100, 100],
  [208, 208],
  [350, 350],
  [100, 208],
  [208, 60],
  [30, 208],
] as const;
const cases = PHONES.flatMap(([count, song]) =>
  [0, 20].flatMap((wobble) =>
    (Object.keys(KNOWN) as (keyof typeof KNOWN)[]).flatMap((known) =>
      ([[1, 180], [2, 70]] as const).flatMap(([bars, bpm]) => (['song', 'live'] as const).map((page) => ({ count, song, wobble, known, bars, bpm, page }))),
    ),
  ),
);

/** The worst of each figure, by Play: printed with TABLE=1. */
const worst: Record<string, { count: number; track: number; apart: number; rates: number }> = {};
const note = (key: string, got: { count: number; track: number; rates: number[] }) => {
  const w = (worst[key] ??= { count: 0, track: 0, apart: 0, rates: 0 });
  for (const [k, v] of [['count', got.count], ['track', got.track], ['apart', got.count - got.track]] as const) if (Math.abs(v) > Math.abs(w[k])) w[k] = Math.round(v);
  if (got.rates.length) w.rates++;
};

describe('a counted Play on Android, bar 1', () => {
  afterAll(() => {
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.TABLE) console.log(Object.keys(worst).sort().map((k) => `${k}: ${JSON.stringify(worst[k])}`).join('\n'));
  });

  it.each(cases)('$page, count $count ms, song $song ms, ±$wobble, known $known, $bars bar(s) at $bpm', async ({ count, song, wobble, known, ...shape }) => {
    lag = { count, song };
    jitter = wobble;
    turn = 0;
    KNOWN[known]();
    for (const n of [1, 2, 3]) {
      const got = await play(shape);
      note(`Play ${n}, ±${wobble}, ${known}${count === song ? '' : `, ${count}/${song}`}`, got);
      // Whatever each start took: the song is heard with the count, from the first Play.
      expect(Math.abs(got.count - got.track), `together, Play ${n}`).toBeLessThanOrEqual(22);
      // Nothing known, the very first Play: together when both start alike, with no speed change.
      if (known === 'none' && n === 1) {
        if (count === song) expect(Math.abs(got.count - got.track)).toBeLessThan(15 + 2 * wobble);
        continue;
      }
      // One cold count start that the song's can't show up: both early for that one Play, and together.
      if (known === 'one cold' && n === 1) continue;
      expect(Math.abs(got.count), `count, Play ${n}`).toBeLessThan(20 + 2 * wobble);
      expect(Math.abs(got.track), `track, Play ${n}`).toBeLessThan(20 + 2 * wobble);
      if (!wobble) expect(got.rates, `speed, Play ${n}`).toEqual([]);
    }
  });

  it('Stop ends the count’s file, frees its player, and lends the next start nothing', async () => {
    lag = { count: 208, song: 208 };
    jitter = 0;
    remember(100);
    const end = countRight([{ inMs: 700, one: true }, { inMs: 1200, one: false }], 1);
    await pass(800);
    const said = players[players.length - 1];
    expect(said.paused).toBe(false);
    expect(countNow()?.lead).toBe(100);
    end();
    expect(said.paused).toBe(true);
    expect(said.freed).toBe(true);
    expect(countNow()).toBeNull();
  });

  it('one screen’s Stop leaves another’s count sounding', async () => {
    lag = { count: 30, song: 30 };
    jitter = 0;
    const page = countRight([{ inMs: 700, one: true }], 1);
    const state: CountInState = { seq: 9, from: 'leader', on: true, songId: 's1', bpm: 120, time: '4/4', groups: null, bars: 1, pickup: 0, style: 'up', startAt: wallNow() + PRESS_TO_FIRST };
    render(<StageCountInOverlay state={state} offset={0} accent="#fff" canStop onStop={() => {}} />);
    await pass(900);
    const live = players[players.length - 1];
    page();
    expect(live.paused).toBe(false);
  });
});
