// The start of a recording on Android: measured, remembered for the output, and put in place with no jump.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followStartOutput, learnStart, startLead } from '../trackLead';
import { countedBy, leadOf, measureStart, nudge, remember, settle, startsKnown, startsOn } from '../trackStart';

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

  it('does not let a quicker silent start pull down what two heard ones say', () => {
    for (const ms of [208, 212]) remember(ms, 'speaker:');
    remember(30, 'speaker:|quiet');
    expect(leadOf('speaker:')).toBe(208);
  });

  // One heard start alone: kept when the silent ones are near it, left out when it was a cold one.
  it('takes one heard start only as far as the silent ones bear it out', () => {
    remember(208, 'speaker:');
    expect(leadOf('speaker:')).toBe(100);
    for (const ms of [150, 160]) remember(ms, 'speaker:|quiet');
    expect(leadOf('speaker:')).toBe(208);
    remember(350, 'usb:');
    for (const ms of [30, 35]) remember(ms, 'usb:|quiet');
    expect(leadOf('usb:')).toBe(30);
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

// Before anybody presses anything.
describe('what a start takes, learnt as a screen opens', () => {
  beforeEach(() => void vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)'));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const learn = async () => {
    const done = learnStart('blob:x');
    await vi.advanceTimersByTimeAsync(4000);
    await done;
  };

  it('two starts heard as any sound is (not muted), once for each output', async () => {
    const made = fakeAudio(120);
    await learn();
    expect(made).toHaveLength(2);
    expect(made.every((el) => !el.muted && el.paused)).toBe(true);
    expect(await startLead()).toBeCloseTo(120, -1);
    await learn();
    expect(made).toHaveLength(2);
    route.now = { kind: 'bluetooth', name: 'Buds' };
    await learn();
    expect(made).toHaveLength(4);
    route.now = { kind: 'speaker', name: '' };
  });

  it('keeps what it learnt apart from what was heard', async () => {
    startsOn('speaker:');
    remember(208);
    fakeAudio(150);
    await learn();
    expect(leadOf()).toBe(208);
  });

  it('a count being said lends its lead to the track, whatever was learnt since', async () => {
    countedBy({ lead: 0, shift: Promise.resolve(0) });
    fakeAudio(120);
    await learn();
    expect(await startLead()).toBe(0);
    countedBy(null);
    expect(await startLead()).toBeCloseTo(120, -1);
  });
});
