import { describe, expect, it, beforeEach } from 'vitest';
import { LIVE_V2_DEVICE_KEY, liveV2On } from './liveV2';
import { FLAG_DEFAULTS, resolveFlag } from './flags';

beforeEach(() => localStorage.clear());

describe('live v2 switch', () => {
  it('is on by default, also on a phone with no answer from the server; the switch turns it off', () => {
    expect(FLAG_DEFAULTS.live_v2).toBe(true);
    expect(resolveFlag('live_v2', null)).toBe(true);
    expect(resolveFlag('live_v2', { platform: { live_v2: false }, band: { live_v2: true } })).toBe(false);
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
