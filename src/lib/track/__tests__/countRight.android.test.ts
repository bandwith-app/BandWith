// Android, a counted-in Play with the click on the right: the ticks and the track must be heard together.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countRight } from '../countRight';
import { followStartOutput, startLead } from '../../trackLead';
import { measureStart, settle } from '../../trackStart';

vi.mock('../../audioOutput', () => ({ currentAudioOutput: async () => ({ kind: 'speaker', name: '' }), onAudioOutputChange: () => () => {} }));

/** How long after play() a player is heard, and how much later than it says the Web Audio of this phone is. */
const START = 208;
const UNDECLARED = 63;
const BEAT = 453;
const BEATS = 4;
const DOWNBEAT = 1191;
const COUNT_LEAD = 1500;

type Fake = HTMLMediaElement & { told: number | null; rates: number[] };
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
    paused: true,
    ended: false,
    load() {},
    removeAttribute() {},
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
      el.rates.push(r);
    },
  });
  return el;
}

/** Every tick as it is heard (ms of performance.now), whichever way it was sent. */
let ticks: number[] = [];
let counts: Fake[] = [];
let wav: ArrayBuffer | null = null;
let stop: () => void = () => {};

/** The first sound of each tick in the count's file (right channel), ms. */
function ticksIn(file: ArrayBuffer): number[] {
  const v = new DataView(file);
  const rate = v.getUint32(24, true);
  const at: number[] = [];
  let quiet = rate;
  for (let i = 0; 44 + i * 4 + 4 <= file.byteLength; i++) {
    expect(v.getInt16(44 + i * 4, true)).toBe(0); // nothing on the left, the PA's side
    if (Math.abs(v.getInt16(46 + i * 4, true)) > 300) {
      if (quiet > rate * 0.1) at.push((i / rate) * 1000);
      quiet = 0;
    } else quiet++;
  }
  return at;
}

beforeEach(() => {
  localStorage.clear();
  ticks = [];
  counts = [];
  wav = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome');
  vi.stubGlobal('Audio', function () {
    const el = element(START);
    Object.defineProperty(el, 'src', { set: () => queueMicrotask(() => el.dispatchEvent(new Event('canplay'))) });
    counts.push(el);
    return el;
  });
  const create = URL.createObjectURL;
  URL.createObjectURL = vi.fn((b: Blob) => {
    wav = (b as Blob & { bytes?: ArrayBuffer }).bytes ?? null;
    return 'blob:count';
  });
  URL.revokeObjectURL = vi.fn();
  void create;
  vi.stubGlobal('AudioContext', function () {
    const node = () => ({ connect: (to: unknown) => to, pan: { value: 0 }, frequency: { value: 0 }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
    return {
      get currentTime() {
        return performance.now() / 1000;
      },
      outputLatency: 0,
      destination: {},
      resume: async () => {},
      createStereoPanner: node,
      createGain: node,
      createOscillator: () => ({ ...node(), start: (at: number) => ticks.push(at * 1000 + UNDECLARED), stop() {} }),
    };
  });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** As the song page does it: count on the right, then the track told `lead` before its moment. */
async function play() {
  ticks = [];
  counts = [];
  const bar1 = performance.now() + COUNT_LEAD + BEATS * BEAT;
  const fileAt = bar1 - DOWNBEAT;
  stop = countRight(Array.from({ length: BEATS }, (_, i) => ({ inMs: COUNT_LEAD + i * BEAT, one: i === 0 })), 1);
  let lead: number | undefined;
  void startLead(fileAt - performance.now()).then((ms) => (lead = ms));
  while (lead == null) await vi.advanceTimersByTimeAsync(5);
  const track = element(START);
  await vi.advanceTimersByTimeAsync(fileAt - lead - performance.now());
  const measured = measureStart(track);
  await track.play();
  void settle(track, lead, measured);
  await vi.advanceTimersByTimeAsync(8000);
  const count = counts[counts.length - 1];
  if (count && wav) ticks = ticksIn(wav).map((ms) => count.told! + START + ms);
  // Where the file's first beat of bar 1 is heard, from where the file is now.
  const downbeatHeard = performance.now() + (DOWNBEAT - track.currentTime * 1000);
  return { ticks, off: downbeatHeard - (ticks[0] + BEATS * BEAT), rates: track.rates };
}

describe('the count on the right, on Android', () => {
  it('is heard with the track at bar 1, the first Play included, and no speed change from the second', async () => {
    const stop = followStartOutput();
    const first = await play();
    expect(first.ticks).toHaveLength(BEATS);
    expect(Math.abs(first.off)).toBeLessThan(15);
    for (let i = 2; i <= 3; i++) {
      stop();
      const next = await play();
      expect(Math.abs(next.off)).toBeLessThan(15);
      expect(next.rates).toEqual([]);
      expect(next.ticks[1] - next.ticks[0]).toBeCloseTo(BEAT, -1);
    }
    stop();
    // Three plays, timer by timer: over 5 s on a busy machine.
  }, 30_000);
});
