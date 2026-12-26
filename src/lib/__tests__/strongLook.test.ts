import { afterEach, describe, expect, it } from 'vitest';
import { FLAG_DEFAULTS } from '../flags';
import { STRONG_LOOK_DEVICE_KEY, strongLookOn } from '../strongLook';

afterEach(() => localStorage.clear());

describe('strong_look', () => {
  it('is off until somebody turns it on', () => {
    expect(FLAG_DEFAULTS.strong_look).toBe(false);
    expect(strongLookOn(false)).toBe(false);
    localStorage.setItem(STRONG_LOOK_DEVICE_KEY, 'on');
    expect(strongLookOn(false)).toBe(true);
    localStorage.setItem(STRONG_LOOK_DEVICE_KEY, 'off');
    expect(strongLookOn(true)).toBe(false);
  });
});
