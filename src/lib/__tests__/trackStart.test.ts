// The start of a recording on Android: measured, remembered for the output, and put in place with no jump.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followStartOutput, startLead } from '../trackLead';
import { countedBy, countNow, leadOf, measureStart, nudge, remember, settle, startsKnown, startsOn, uncounted } from '../trackStart';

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
  Object.defineProperty(el, 'currentTime', { configurable: true, get: () => at + (told == null ? 0 : Math.max(0, performance.now() - told - late) / 1000) });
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

  // Samsung, 12-29: -26, 23, 78, 139 and 213 read for starts that all took about the same.
  it('is not read while the player’s position is not true yet', async () => {
    const el = slow(290);
    const real = Object.getOwnPropertyDescriptor(el, 'currentTime')!.get!;
    let told = 0;
    Object.defineProperty(el, 'currentTime', { get: () => (el.paused ? 0 : Math.max(real(), Math.min(0.07, (performance.now() - told) / 1000))) });
    const measured = measureStart(el);
    told = performance.now();
    el.begin();
    const lag = measured();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await lag)?.ms).toBeCloseTo(290, -1);
  });

  it('a song starts with the count it follows: as late, or as early, as that was heard', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)');
    startsOn('speaker:');
    for (const [shift, lead] of [[60, 90], [-40, 190]]) {
      const count = { lead: 150, shift: Promise.resolve(shift) };
      countedBy(count);
      expect(await startLead(1000)).toBe(lead);
      uncounted(count);
    }
    // Not known in time: as told.
    const slowly = { lead: 150, shift: new Promise<number>(() => {}) };
    countedBy(slowly);
    const asked = startLead(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await asked).toBe(150);
    uncounted(slowly);
  });

  it('the count’s page is gone before the song is measured: the song still goes with that count', async () => {
    const el = slow(150);
    const count = { lead: 100, shift: Promise.resolve(60) };
    countedBy(count);
    const measured = measureStart(el);
    const beside = countNow();
    el.begin();
    uncounted(count);
    // Told 40 before (100 - 60), heard 110 after its moment, the count 60 after: 50 to take up, not 110.
    void settle(el, 40, measured, beside);
    await vi.advanceTimersByTimeAsync(1000);
    expect(el.playbackRate).toBeGreaterThan(1);
    await vi.advanceTimersByTimeAsync(1300);
    expect(el.playbackRate).toBe(1);
  });

  it('keeps the last three, and of two takes the shorter', () => {
    for (const ms of [90, 210, 140, 160]) remember(ms, 'speaker:');
    expect(leadOf('speaker:')).toBe(160);
    for (const ms of [210, 140]) remember(ms, 'usb:');
    expect(leadOf('usb:')).toBe(140);
    expect(leadOf('bluetooth:Buds')).toBeNull();
  });

  it('takes up what is left a touch faster, then goes as written', async () => {
    const el = slow(100);
    const measured = measureStart(el);
    el.begin();
    void settle(el, 0, measured);
    await vi.advanceTimersByTimeAsync(900);
    expect(el.playbackRate).toBeGreaterThan(1);
    expect(el.playbackRate).toBeLessThanOrEqual(1.04);
    await vi.advanceTimersByTimeAsync(3000);
    expect(el.playbackRate).toBe(1);
  });

  // Never before the one: a single slow start (a cold file) is not trusted as far as it says.
  it('trusts a long lead only when two starts say so', () => {
    remember(600, 'speaker:');
    expect(leadOf('speaker:')).toBeLessThanOrEqual(250);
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
    await vi.advanceTimersByTimeAsync(900);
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
    await vi.advanceTimersByTimeAsync(900);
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
    await vi.advanceTimersByTimeAsync(900);
    expect(leadOf('speaker:')).toBeCloseTo(150, -1);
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
    await vi.advanceTimersByTimeAsync(900);
    expect(startsKnown('speaker:')).toBe(0);
  });

  // The count's short file and the song can start differently: each is known apart, for each output.
  it('keeps the count’s starts apart from the song’s, and lends one to the other only while it has none', () => {
    expect(leadOf('speaker:', 'count')).toBeNull();
    remember(208, 'speaker:');
    expect(leadOf('speaker:', 'count')).toBe(208);
    remember(60, 'speaker:', 'count');
    expect(leadOf('speaker:', 'count')).toBe(60);
    expect(leadOf('speaker:')).toBe(208);
  });

  // The count is the first thing a Play sounds, so the one that can be cold.
  it('takes a count’s only start far over the song’s for a cold one', () => {
    remember(30, 'speaker:');
    remember(350, 'speaker:', 'count');
    expect(leadOf('speaker:', 'count')).toBe(30);
    remember(40, 'speaker:', 'count');
    expect(leadOf('speaker:', 'count')).toBe(40);
  });

  it('of three starts takes the middle one, so one odd one changes nothing', () => {
    for (const ms of [210, 190, 208]) remember(ms, 'speaker:');
    expect(leadOf('speaker:')).toBe(208);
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

describe('nothing is started to learn from', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a start never known is led by nothing, and no player is made', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)');
    const made = fakeAudio(120);
    expect(await startLead()).toBe(0);
    expect(made).toHaveLength(0);
  });

  it('a count being said has decided the song’s lead, whatever is learnt since', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15)');
    const count = { lead: 90, shift: Promise.resolve(0) };
    countedBy(count);
    startsOn('speaker:');
    remember(120);
    expect(await startLead()).toBe(90);
    uncounted(count);
    expect(await startLead()).toBe(120);
  });
});
