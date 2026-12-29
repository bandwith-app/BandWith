// The start of a recording on Android: measured, remembered for the output, and put in place with no jump.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followStartOutput, startLead } from '../trackLead';
import { leadOf, measureStart, nudge, remember, settle, startsKnown, startsOn } from '../trackStart';

const route = vi.hoisted(() => ({ now: { kind: 'speaker', name: '' }, change: null as ((o: { kind: string; name: string }) => void) | null }));
vi.mock('../audioOutput', () => ({
  currentAudioOutput: async () => route.now,
  onAudioOutputChange: (fn: (o: { kind: string; name: string }) => void) => {
    route.change = fn;
    return () => (route.change = null);
  },
}));

/** An element whose sound comes `late` ms after play(), from `at` seconds into its file. */
function slow(late: number, at = 0) {
  const el = new EventTarget() as HTMLMediaElement & { begin: () => void };
  let told: number | null = null;
  Object.assign(el, { paused: true, ended: false, playbackRate: 1 });
  Object.defineProperty(el, 'currentTime', { get: () => at + (told == null ? 0 : Math.max(0, performance.now() - told - late) / 1000) });
  el.begin = () => {
    told = performance.now();
    (el as { paused: boolean }).paused = false;
  };
  return el;
}

/** `new Audio()`, each heard `late` ms after play(). */
function fakeAudio(late: number) {
  const made: (HTMLMediaElement & { begin: () => void })[] = [];
  vi.stubGlobal('Audio', function () {
    const el = slow(late);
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
  return made;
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
    expect((await lag)?.ms).toBeCloseTo(180, -1);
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

  // Never before the one: a single slow start (a cold file) is not trusted as far as it says.
  it('trusts a long lead only when two starts say so', () => {
    remember(600, 'speaker:');
    expect(leadOf('speaker:')).toBeLessThanOrEqual(100);
    remember(50, 'speaker:');
    expect(leadOf('speaker:')).toBe(50);
    remember(320, 'usb:');
    remember(300, 'usb:');
    expect(leadOf('usb:')).toBe(300);
  });

  const run = async (el: ReturnType<typeof slow>) => {
    const measured = measureStart(el);
    el.begin();
    void settle(el, 0, measured);
    await vi.advanceTimersByTimeAsync(600);
  };

  it('does not learn from a start in the middle of the file, or one that had to wait for data', async () => {
    startsOn('speaker:');
    await run(slow(300, 42));
    expect(leadOf('speaker:')).toBeNull();
    const el = slow(300);
    const measured = measureStart(el);
    el.begin();
    void settle(el, 0, measured);
    el.dispatchEvent(new Event('waiting'));
    await vi.advanceTimersByTimeAsync(600);
    expect(leadOf('speaker:')).toBeNull();
    // Heard late all the same: put right.
    expect(el.playbackRate).toBeGreaterThan(1);
  });

  // Live seeks just before each counted Play, and Chrome then says `waiting` though the file is all here.
  it('learns from a counted Play after its own seek, with the file already here', async () => {
    startsOn('speaker:');
    const el = slow(150);
    Object.assign(el, { buffered: { length: 1, start: () => 0, end: () => 4 }, duration: 4 });
    const measured = measureStart(el);
    el.begin();
    void settle(el, 0, measured);
    el.dispatchEvent(new Event('waiting'));
    await vi.advanceTimersByTimeAsync(600);
    expect(leadOf('speaker:')).toBe(100);
    expect(startsKnown('speaker:')).toBe(1);
  });

  it('does not learn from one that ran out of data once it had started', async () => {
    startsOn('speaker:');
    const el = slow(100);
    Object.assign(el, { buffered: { length: 1, start: () => 0, end: () => 4 }, duration: 4 });
    const measured = measureStart(el);
    el.begin();
    void settle(el, 0, measured);
    await vi.advanceTimersByTimeAsync(180);
    el.dispatchEvent(new Event('waiting'));
    await vi.advanceTimersByTimeAsync(600);
    expect(startsKnown('speaker:')).toBe(0);
  });

  // A count too short for a silent start: the first Play is the only one measured, and one alone is not believed far.
  it('confirms a first measurement with a silent start once that Play stops, so the next is in place', async () => {
    startsOn('speaker:');
    const made = fakeAudio(210);
    const el = slow(220);
    Object.assign(el, { getAttribute: () => 'blob:x' });
    await run(el);
    expect(made).toHaveLength(0);
    expect(leadOf('speaker:')).toBe(100);
    el.dispatchEvent(new Event('pause'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(made).toHaveLength(1);
    expect(made[0].muted).toBe(true);
    expect(leadOf('speaker:')).toBeCloseTo(210, -1);
    vi.unstubAllGlobals();
  });

  it('puts right a start as far off as the longest lead', () => {
    const el = slow(0);
    nudge(el, -380);
    expect(el.playbackRate).toBeLessThan(1);
  });

  it('does not let an old correction end the new one, and ends with its file', async () => {
    const el = slow(0);
    nudge(el, 100);
    await vi.advanceTimersByTimeAsync(2000);
    nudge(el, -200);
    await vi.advanceTimersByTimeAsync(1000);
    expect(el.playbackRate).toBeLessThan(1);
    el.dispatchEvent(new Event('emptied'));
    expect(el.playbackRate).toBe(1);
    // A new start begins as written, whatever was being put right.
    nudge(el, 100);
    measureStart(el);
    expect(el.playbackRate).toBe(1);
  });

  it('keeps each output’s own lead as the sound moves', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)');
    for (const ms of [200, 210]) remember(ms, 'bluetooth:Buds');
    for (const ms of [60, 70]) remember(ms, 'speaker:');
    const stop = followStartOutput();
    await vi.advanceTimersByTimeAsync(0);
    expect(leadOf()).toBe(60);
    route.change!({ kind: 'bluetooth', name: 'Buds' });
    expect(leadOf()).toBe(200);
    stop();
    vi.restoreAllMocks();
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
    const made = fakeAudio(120);
    const lead = startLead('blob:x', 3000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await lead).toBeCloseTo(120, -1);
    // Twice: one start alone says too little.
    expect(made).toHaveLength(2);
    expect(made.every((el) => el.muted && el.paused)).toBe(true);
    // Measured now: no second try; with little time and nothing measured, none either.
    expect(await startLead('blob:x', 3000)).toBeCloseTo(120, -1);
    localStorage.clear();
    expect(await startLead('blob:x', 200)).toBe(0);
    expect(made).toHaveLength(2);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
