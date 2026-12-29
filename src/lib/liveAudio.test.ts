import { afterEach, describe, expect, it, vi } from 'vitest';
import { __resetLiveAudio, audioContext, contextTimeAt, startAudioScheduler, unlockAudio, wallNow, type ScheduledSound } from './liveAudio';

/** A fake AudioContext whose clock is the page's clock (s). */
const started: { when: number; hz: number }[] = [];
let stopped = 0;
class FakeCtx {
  state = 'running';
  outputLatency = 0;
  get currentTime() {
    return performance.now() / 1000;
  }
  getOutputTimestamp() {
    return { contextTime: performance.now() / 1000, performanceTime: performance.now() };
  }
  resume() {
    return Promise.resolve();
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x };
  }
  createOscillator() {
    let hz = 0;
    return {
      type: '',
      frequency: { setValueAtTime: (v: number) => (hz = v) },
      connect: (g: unknown) => g,
      start: (when: number) => started.push({ when, hz }),
      stop: (when?: number) => {
        if (when === undefined) stopped++;
      },
    };
  }
  get destination() {
    return {};
  }
}

afterEach(() => {
  vi.useRealTimers();
  started.length = 0;
  stopped = 0;
  __resetLiveAudio();
  delete (document as unknown as { hidden?: boolean }).hidden;
  delete (window as unknown as { AudioContext?: unknown }).AudioContext;
});

describe('liveAudio', () => {
  it('maps a wall-clock time onto the audio clock, minus the output latency', () => {
    const c = { currentTime: 10, getOutputTimestamp: () => ({ contextTime: 10, performanceTime: 5000 }), outputLatency: 0.02 };
    const wall = performance.timeOrigin + 5000;
    expect(contextTimeAt(c as never, wall + 250, wall)).toBeCloseTo(10.23, 5);
  });

  it('schedules each sound once, at its time, a little ahead; Stop silences the rest', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeCtx;
    const t0 = wallNow();
    const beats: ScheduledSound[] = [0, 500, 1000, 1500].map((ms, i) => ({ key: `b${i}`, at: t0 + 100 + ms, sound: { kind: i === 0 ? 'bar' : 'beat' } }));
    const stop = startAudioScheduler((from, to) => beats.filter((b) => b.at >= from - 1 && b.at <= to));
    vi.advanceTimersByTime(700);
    // Beats at +100 and +600 are on the audio clock, at their time, the downbeat higher.
    expect(started.map((s) => Math.round(s.when * 1000 - performance.now() + 700))).toEqual([100, 600]);
    expect(started[0].hz).toBeGreaterThan(started[1].hz);
    stop();
    vi.advanceTimersByTime(2000);
    expect(started).toHaveLength(2);
    expect(stopped).toBe(2);
  });

  it('does nothing where there is no Web Audio', () => {
    const stop = startAudioScheduler(() => [{ key: 'x', at: wallNow(), sound: { kind: 'bar' } }]);
    expect(started).toHaveLength(0);
    stop();
  });

  // ── After a call, or Siri ──
  /** iOS: the context is "interrupted", and stays so until it is asked to go on. Its clock stands still meanwhile. */
  class CallCtx extends FakeCtx {
    static last: CallCtx;
    listeners = new Set<() => void>();
    frozen: number | null = null;
    resumed = 0;
    /** The phone lets it go on (the call is over). */
    may = true;
    constructor() {
      super();
      CallCtx.last = this;
    }
    get currentTime() {
      return this.frozen ?? performance.now() / 1000;
    }
    getOutputTimestamp() {
      return { contextTime: this.currentTime, performanceTime: performance.now() };
    }
    addEventListener(_: string, l: () => void) {
      this.listeners.add(l);
    }
    go(state: string) {
      this.state = state;
      this.frozen = state === 'running' ? null : performance.now() / 1000;
      this.listeners.forEach((l) => l());
    }
    resume() {
      this.resumed++;
      if (this.may && this.state !== 'running') this.go('running');
      return Promise.resolve();
    }
  }
  const withCalls = () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    (window as unknown as { AudioContext: unknown }).AudioContext = CallCtx;
  };
  const seen = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('a call: it goes on by itself when it can, when the app is seen again, and never under the call', () => {
    withCalls();
    unlockAudio();
    const c = CallCtx.last;
    c.resumed = 0;
    c.may = false;
    c.go('interrupted');
    seen(true);
    const under = c.resumed;
    c.go('interrupted');
    expect(c.resumed).toBe(under); // Another app in front: left alone.
    c.may = true;
    seen(false);
    expect(c.state).toBe('running');
    // Siri over the app, which stays in front.
    c.go('interrupted');
    expect(c.state).toBe('running');
  });

  it('nobody has asked for a sound yet: nothing wakes it', () => {
    withCalls();
    audioContext();
    CallCtx.last.go('suspended');
    seen(false);
    expect(CallCtx.last.resumed).toBe(0);
  });

  it('a count started by the band while it is still interrupted: it wakes it, and is heard from there on, on its beats', () => {
    withCalls();
    unlockAudio();
    const c = CallCtx.last;
    c.may = false;
    c.go('interrupted');
    const t0 = wallNow();
    const beats: ScheduledSound[] = [0, 500, 1000, 1500].map((ms, i) => ({ key: `b${i}`, at: t0 + 100 + ms, sound: { kind: 'beat' } }));
    c.resumed = 0;
    const from = performance.now();
    const stop = startAudioScheduler((a, b) => beats.filter((x) => x.at >= a - 1 && x.at <= b));
    expect(c.resumed).toBeGreaterThan(0);
    vi.advanceTimersByTime(700);
    expect(started).toHaveLength(0); // Not laid on a clock that stands still: they would all sound at once after.
    expect(c.resumed).toBeLessThan(10);
    c.may = true;
    vi.advanceTimersByTime(1200);
    expect(started.map((s) => Math.round(s.when * 1000 - from))).toEqual([1100, 1600]);
    stop();
  });

  it('interrupted in the middle of a count: what was laid ahead is taken back, not heard late', () => {
    withCalls();
    unlockAudio();
    const c = CallCtx.last;
    const t0 = wallNow();
    const stop = startAudioScheduler((a, b) => [{ key: 'x', at: t0 + 120, sound: { kind: 'bar' as const } }].filter((x) => x.at >= a - 1 && x.at <= b));
    expect(started).toHaveLength(1);
    c.may = false;
    c.go('interrupted');
    vi.advanceTimersByTime(50);
    expect(stopped).toBe(1);
    stop();
  });
});

// Chrome (Android too): the output timestamp is already what is leaving the device, the latency already in it.
describe('an engine whose timestamp counts the output latency', () => {
  const engine = (stamp: number, latency: number) => ({ currentTime: 10, getOutputTimestamp: () => ({ contextTime: stamp, performanceTime: 5000 }), outputLatency: latency }) as never;
  const wall = performance.timeOrigin + 5000;

  it('does not take it off twice', () => {
    // 0.2 s of output (Bluetooth): 9.8 is heard now.
    expect(contextTimeAt(engine(9.8, 0.2), wall + 250, wall)).toBeCloseTo(10.05, 5);
  });

  it('leaves alone a timestamp that stood still while the sound was away', () => {
    expect(contextTimeAt(engine(2, 0.02), wall + 250, wall)).toBeCloseTo(10.23, 5);
  });
});
