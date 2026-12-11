import { afterEach, describe, expect, it, vi } from 'vitest';
import { startCatchUp, startSafetyNetPoll } from '../safetyNetPoll';

/**
 * Offline phase 1 (owner, 12-11: "up to date to the last connection, possibly
 * in the background"): when the signal comes back, the lists fetch again by
 * themselves, with no spinner and no tap on "Try again".
 */
const stops: Array<() => void> = [];
afterEach(() => stops.splice(0).forEach((s) => s()));

describe('back online, the lists catch up by themselves', () => {
  it('the slow refresh (gigs, the bell) runs when the signal comes back', () => {
    const refresh = vi.fn();
    stops.push(startSafetyNetPoll(refresh));
    window.dispatchEvent(new Event('online'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('lists with no slow refresh (bands, quotes) catch up too, and stop when closed', () => {
    const refresh = vi.fn();
    const stop = startCatchUp(refresh);
    window.dispatchEvent(new Event('online'));
    stop();
    window.dispatchEvent(new Event('online'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
