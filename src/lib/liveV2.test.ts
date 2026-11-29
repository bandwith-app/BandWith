import { describe, expect, it, beforeEach } from 'vitest';
import { LIVE_V2_DEVICE_KEY, liveV2On } from './liveV2';
import { FLAG_DEFAULTS } from './flags';

beforeEach(() => localStorage.clear());

describe('live v2 switch', () => {
  it('is off by default (band flag live_v2)', () => {
    expect(FLAG_DEFAULTS.live_v2).toBe(false);
    expect(liveV2On(false)).toBe(false);
    expect(liveV2On(true)).toBe(true);
  });

  it('a test device can force it on or off (emulator and two-phone checks)', () => {
    localStorage.setItem(LIVE_V2_DEVICE_KEY, 'on');
    expect(liveV2On(false)).toBe(true);
    localStorage.setItem(LIVE_V2_DEVICE_KEY, 'off');
    expect(liveV2On(true)).toBe(false);
    localStorage.setItem(LIVE_V2_DEVICE_KEY, 'maybe');
    expect(liveV2On(true)).toBe(true);
  });
});
