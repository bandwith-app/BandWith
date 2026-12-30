// Android: the count on the right is laid again as the recording begins. A beat due sooner than a new file can say
// it stays with the file playing: none is lost, none said twice.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countRight } from '../countRight';

vi.mock('@/lib/trackStart', async (orig) => ({
  ...(await orig<typeof import('@/lib/trackStart')>()),
  startsLate: () => true,
  leadOf: () => 200,
}));

const players: { bytes: ArrayBuffer; paused: number | null }[] = [];
let made: Blob[] = [];
beforeEach(() => {
  players.length = 0;
  made = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('Audio', class extends EventTarget {
    preload = '';
    me = { bytes: new ArrayBuffer(0), paused: null as number | null };
    set src(url: string) {
      this.me.bytes = (made[made.length - 1] as unknown as { bytes: ArrayBuffer }).bytes;
      players.push(this.me);
    }
    get src() { return 'blob:x'; }
    pause() {
      this.me.paused ??= performance.now();
    }
    load() {}
    removeAttribute() {}
    getAttribute() { return this.src; }
    play() { return Promise.resolve(); }
  });
  URL.createObjectURL = vi.fn((b) => (made.push(b as Blob), 'blob:x'));
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** How many beats a count's file says. */
function said({ bytes }: { bytes: ArrayBuffer }) {
  const v = new DataView(bytes);
  const rate = v.getUint32(24, true);
  let n = 0;
  let quiet = rate;
  for (let i = 0; 44 + i * 4 + 4 <= bytes.byteLength; i++) {
    if (Math.abs(v.getInt16(46 + i * 4, true)) > 300) {
      if (quiet > rate * 0.1) n++;
      quiet = 0;
    } else quiet++;
  }
  return n;
}
const beats = (from: number, hushed: number[] = []) =>
  [500, 1000, 1500].map((ms, i) => ({ inMs: ms - from, one: false, hushed: hushed.includes(i) }));

describe('the count on the right laid again', () => {
  it('the beat too close for a new file is left with the one playing, and said once', () => {
    const first = countRight(beats(0), 1);
    vi.advanceTimersByTime(400);
    const start = performance.now();
    const second = countRight(beats(400, [2]), 1, first);
    expect(players[0].paused).toBeNull(); // it still has the beat due in 100 ms
    expect(said(players[1])).toBe(1); // the second beat only
    vi.advanceTimersByTime(250);
    expect(players[0].paused).toBeGreaterThanOrEqual(start + 100);
    second();
  });

  it('nothing more of ours to come: the close beat is still heard', () => {
    const first = countRight(beats(0), 1);
    vi.advanceTimersByTime(400);
    const second = countRight(beats(400, [1, 2]), 1, first);
    expect(players[0].paused).toBeNull();
    expect(players.slice(1).map(said).every((n) => n === 0)).toBe(true);
    vi.advanceTimersByTime(250);
    expect(players[0].paused).not.toBeNull();
    second();
  });

  it('stopped, both are', () => {
    const first = countRight(beats(0), 1);
    vi.advanceTimersByTime(400);
    countRight(beats(400), 1, first)();
    expect(players.every((p) => p.paused != null)).toBe(true);
  });
});
