// The start of a recording on Android: measured, remembered for the output, and put in place with no jump.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startLead } from '../trackLead';
import { leadOf, measureStart, nudge, remember, settle } from '../trackStart';

/** An element whose sound comes `late` ms after play(). */
function slow(late: number) {
  const el = new EventTarget() as HTMLMediaElement & { begin: () => void };
  let told: number | null = null;
  Object.assign(el, { paused: true, ended: false, playbackRate: 1 });
  Object.defineProperty(el, 'currentTime', { get: () => (told == null ? 0 : Math.max(0, performance.now() - told - late) / 1000) });
  el.begin = () => {
    told = performance.now();
    (el as { paused: boolean }).paused = false;
  };
  return el;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => vi.useRealTimers());

describe('the start of a recording', () => {
  it('is measured from the file’s own clock', async () => {
    const el = slow(180);
    const measured = measureStart(el);
    el.begin();
    const lag = measured();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await lag).toBeCloseTo(180, -1);
  });

  it('keeps the shortest of the last three: early is never heard', () => {
    for (const ms of [90, 210, 140, 160]) remember(ms, 'speaker:');
    expect(leadOf('speaker:')).toBe(140);
    expect(leadOf('bluetooth:Buds')).toBeNull();
  });

  it('takes up what is left a touch faster, then goes as written', async () => {
    const el = slow(100);
    const measured = measureStart(el);
    el.begin();
    void settle(el, 0, measured);
    await vi.advanceTimersByTimeAsync(400);
    expect(el.playbackRate).toBeGreaterThan(1);
    expect(el.playbackRate).toBeLessThanOrEqual(1.04);
    await vi.advanceTimersByTimeAsync(3000);
    expect(el.playbackRate).toBe(1);
  });

  it('leaves alone what is close, and what a pause cut', async () => {
    const el = slow(0);
    nudge(el, 15);
    expect(el.playbackRate).toBe(1);
    nudge(el, -80);
    expect(el.playbackRate).toBeLessThan(1);
    el.dispatchEvent(new Event('pause'));
    expect(el.playbackRate).toBe(1);
  });
});

// Never measured on this output, with a count to wait through: a silent start of the same file first.
describe('the first counted Play on Android', () => {
  it('tries the file silently, and leads by what that took', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)');
    const made: (HTMLMediaElement & { begin: () => void })[] = [];
    vi.stubGlobal('Audio', function () {
      const el = slow(120);
      Object.assign(el, {
        load() {},
        removeAttribute() {},
        play: async () => el.begin(),
        pause: () => Object.assign(el, { paused: true }),
      });
      Object.defineProperty(el, 'src', { set: () => queueMicrotask(() => el.dispatchEvent(new Event('canplay'))) });
      made.push(el);
      return el;
    });
    const lead = startLead('blob:x', 3000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await lead).toBeCloseTo(120, -1);
    expect(made).toHaveLength(1);
    expect(made[0].muted).toBe(true);
    expect(made[0].paused).toBe(true);
    // Measured now: no second try; with little time and nothing measured, none either.
    expect(await startLead('blob:x', 3000)).toBeCloseTo(120, -1);
    localStorage.clear();
    expect(await startLead('blob:x', 200)).toBe(0);
    expect(made).toHaveLength(1);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
