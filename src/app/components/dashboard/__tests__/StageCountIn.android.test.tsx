// Live on Android, the count with its sound on: heard on the band's shared clock, and with the file at bar 1.
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/audioOutput', () => ({ currentAudioOutput: async () => ({ kind: 'speaker', name: '' }), onAudioOutputChange: () => () => {} }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageCountInOverlay } from '../StageCountIn';
import { countInPlan, type CountInState } from '@/lib/countIn';
import { __resetCountInPrefs, COUNTIN_PREFS_KEY } from '@/lib/countInPrefs';
import { __resetLiveAudio, wallNow } from '@/lib/liveAudio';
import { startLead } from '@/lib/trackLead';
import { measureStart, remember, settle, startsOn } from '@/lib/trackStart';

/** How long after play() a player is heard, and how much later than it says the Web Audio of this phone is. */
const START = 208;
const UNDECLARED = 63;
const LEAD_IN = 700;
/** The part of the song a Resume starts from, s. */
const FROM = 42;

type Fake = HTMLMediaElement & { told: number | null; rates: number[] };
function element(late: number, at = 0): Fake {
  const el = new EventTarget() as Fake;
  let rate = 1;
  let pos = at;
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
    paused: true,
    ended: false,
    load() {},
    removeAttribute() {},
    pause: () => Object.assign(el, { paused: true, stopped: performance.now() }),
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
      el.rates.push(r);
    },
  });
  return el;
}

let players: (Fake & { file?: ArrayBuffer; stopped?: number })[] = [];
let oscillators: number[] = [];

/** When each tick of the count's file is heard (performance.now), and which sides have it. */
function heardIn(p: (typeof players)[number]) {
  const out: { at: number; left: boolean }[] = [];
  if (p.file && p.told != null) {
    const v = new DataView(p.file!);
    const rate = v.getUint32(24, true);
    let quiet = rate;
    for (let i = 0; 44 + i * 4 + 4 <= v.byteLength; i++) {
      if (Math.abs(v.getInt16(46 + i * 4, true)) > 300) {
        if (quiet > rate * 0.1) out.push({ at: p.told! + START + (i / rate) * 1000, left: false });
        if (Math.abs(v.getInt16(44 + i * 4, true)) > 300) out[out.length - 1].left = true;
        quiet = 0;
      } else quiet++;
    }
  }
  // Stopped before it, a tick isn't heard.
  const stopped = (p as { stopped?: number }).stopped;
  return out.filter((t) => stopped == null || t.at < stopped);
}
const heard = () => players.flatMap(heardIn);

let agent = 'Mozilla/5.0 (Linux; Android 14) Chrome';
beforeEach(() => {
  agent = 'Mozilla/5.0 (Linux; Android 14) Chrome';
  localStorage.clear();
  localStorage.setItem(COUNTIN_PREFS_KEY, JSON.stringify({ sound: 'click', speaker: true }));
  __resetCountInPrefs();
  __resetLiveAudio();
  players = [];
  oscillators = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  vi.spyOn(navigator, 'userAgent', 'get').mockImplementation(() => agent);
  const files = new Map<string, ArrayBuffer>();
  URL.createObjectURL = vi.fn((b: Blob) => {
    const url = `blob:${files.size}`;
    files.set(url, (b as Blob & { bytes: ArrayBuffer }).bytes);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('Audio', function () {
    const el = element(START) as Fake & { file?: ArrayBuffer };
    Object.defineProperty(el, 'src', {
      set: (url: string) => {
        el.file = files.get(url);
        queueMicrotask(() => el.dispatchEvent(new Event('canplay')));
      },
    });
    players.push(el);
    return el;
  });
  const node = () => ({ connect: (to: unknown) => to, pan: { value: 0 }, frequency: { value: 0, setValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  vi.stubGlobal('AudioContext', function () {
    return {
      get currentTime() {
        return performance.now() / 1000;
      },
      state: 'running',
      outputLatency: 0,
      destination: {},
      resume: async () => {},
      addEventListener() {},
      createStereoPanner: node,
      createGain: node,
      createOscillator: () => ({ ...node(), start: (at: number) => oscillators.push(at * 1000 + UNDECLARED), stop() {} }),
    };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const count = (offset = 0): CountInState => ({ seq: 1, from: 'leader', on: true, bpm: 132, time: '4/4', groups: null, bars: 1, pickup: 0, style: 'up', songId: 's1', startAt: wallNow() + LEAD_IN + offset });
/** Each tick's moment on this phone, as performance.now. */
const due = (state: CountInState, offset = 0) => countInPlan(state).events.map((e) => state.startAt + e.at - offset - performance.timeOrigin);
const overlay = (state: CountInState, offset = 0) => <StageCountInOverlay state={state} offset={offset} accent="#fff" canStop onStop={() => {}} />;
/** A phone that has counted here before. */
const open = async () => {
  startsOn('default');
  remember(START, undefined, 'count');
  remember(START, undefined, 'count');
};
const worst = (state: CountInState, offset = 0) => {
  const want = due(state, offset);
  const got = heard();
  expect(got).toHaveLength(want.length);
  return Math.max(...got.map((g, i) => Math.abs(g.at - want[i])));
};

describe('Live’s count with its sound, on Android', () => {
  it('lands on the shared clock on a phone that only counts, and nothing goes to Web Audio', async () => {
    await open();
    players = [];
    const offset = 5000; // its leader's clock is ahead
    const state = count(offset);
    render(overlay(state, offset));
    await pass(5000);
    expect(worst(state, offset)).toBeLessThan(15);
    expect(oscillators).toEqual([]);
    expect(heard()[0].left).toBe(true); // no track on this phone: both sides
  });

  // Learned a moment before a tick is due: the file playing says that one, the new one the rest.
  it.each([400, -400, 60, -60])('a clock found %i ms different after it starts: every tick still said, once', async (found) => {
    await open();
    players = [];
    const state = count(found);
    const view = render(overlay(state, 0));
    // Its first tick is nearly due.
    await pass(LEAD_IN + found - 150);
    view.rerender(overlay(state, found));
    await pass(5000);
    // The ticks of a file that was stopped before their moment are not heard.
    const stoppedAt = new Map(players.map((p) => [p, p.stopped ?? Infinity]));
    const got = players.flatMap((p) => heardIn(p).filter((t) => t.at < stoppedAt.get(p)!)).map((t) => t.at).sort((a, b) => a - b);
    expect(got).toHaveLength(countInPlan(state).events.length);
    expect(Math.abs(got[got.length - 1] - due(state, found)[4])).toBeLessThan(15);
  });

  it('is set again when the leader’s clock is learned just after it starts', async () => {
    await open();
    players = [];
    const state = count(400);
    const view = render(overlay(state, 0));
    await pass(60);
    view.rerender(overlay(state, 400));
    await pass(5000);
    const got = heard();
    expect(got).toHaveLength(5);
    expect(Math.abs(got[got.length - 1].at - due(state, 400)[4])).toBeLessThan(15);
  });

  it('a Resume from the middle: the file goes with the count at its bar, the first time and after', async () => {
    for (let n = 0; n < 2; n++) {
      players = [];
      const state = count();
      const view = render(overlay(state));
      const bar1 = state.startAt + countInPlan(state).endAt - performance.timeOrigin;
      const asked = startLead();
      await pass(1100);
      const lead = await asked;
      const track = element(START, FROM);
      await pass(bar1 - lead - performance.now());
      const measured = measureStart(track);
      await track.play();
      void settle(track, lead, measured);
      await pass(8000);
      const ticks = heard();
      const spacing = ticks[1].at - ticks[0].at;
      const barHeard = performance.now() - (track.currentTime - FROM) * 1000;
      expect(Math.abs(barHeard - (ticks[0].at + 4 * spacing))).toBeLessThan(15);
      if (n) expect(track.rates).toEqual([]);
      view.unmount();
    }
  });

  it('sound off: nothing is played at all', async () => {
    setOff();
    await open();
    render(overlay(count()));
    await pass(5000);
    expect(players).toEqual([]);
    expect(oscillators).toEqual([]);
  });

  it('an iPhone keeps Web Audio', async () => {
    agent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)';
    await open();
    render(overlay(count()));
    await pass(5000);
    expect(players).toEqual([]);
    expect(oscillators).toHaveLength(4 + 1);
  });
});

function setOff() {
  localStorage.setItem(COUNTIN_PREFS_KEY, JSON.stringify({ sound: 'off', speaker: true }));
  __resetCountInPrefs();
}
