// The leader's clock is learned again twice while a count goes: a tick already heard is never said a second time.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sayTicks } from '../countRight';

const files: { bytes: ArrayBuffer }[] = [];
beforeEach(() => {
  files.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('Audio', class extends EventTarget {
    preload = '';
    src = '';
    pause() {}
    load() {}
    removeAttribute() {}
    getAttribute() { return this.src; }
    play() { return Promise.resolve(); }
  });
  URL.createObjectURL = vi.fn((b) => (files.push(b as unknown as { bytes: ArrayBuffer }), 'blob:x'));
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** How many ticks a count's file says. */
function said(file: { bytes: ArrayBuffer }) {
  const v = new DataView(file.bytes);
  const rate = v.getUint32(24, true);
  let n = 0;
  let quiet = rate;
  for (let i = 0; 44 + i * 4 + 4 <= file.bytes.byteLength; i++) {
    if (Math.abs(v.getInt16(46 + i * 4, true)) > 300) {
      if (quiet > rate * 0.1) n++;
      quiet = 0;
    } else quiet++;
  }
  return n;
}
const ticks = (...inMs: number[]) => inMs.map((ms) => ({ inMs: ms, hz: 1000, level: 0.8 }));

describe('a count made again twice', () => {
  it('says only what is still to be heard', () => {
    const first = sayTicks(ticks(100, 600, 1100), false, () => {});
    vi.advanceTimersByTime(700); // the first two are heard
    const second = sayTicks(ticks(-640, -140, 360), false, () => {}, first);
    expect(said(files[1])).toBe(1);
    // Found to be far later: by the new clock the first two would be to come.
    const third = sayTicks(ticks(100, 600, 1100), false, () => {}, second);
    expect(said(files[2])).toBe(1);
    third.stop();
  });
});
