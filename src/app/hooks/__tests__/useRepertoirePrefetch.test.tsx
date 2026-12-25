import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const m = vi.hoisted(() => ({ native: true, cellular: false, choice: { auto: false, wifiOnly: false }, refresh: vi.fn(async () => true),
  keep: vi.fn(async (_u: string, _b: string, _may: () => boolean) => true) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => m.native } }));
vi.mock('@/lib/appResume', () => ({ onAppResume: () => () => {} }));
vi.mock('@/lib/livePackConsent', () => ({ LIVE_PACK_CHOICE_EVENT: 'x', readChoice: () => m.choice }));
vi.mock('@/lib/offline/repertoire', () => ({ refreshKeptRepertoire: m.refresh, REPERTOIRE_MAX_AGE_MS: 3 * 60 * 60 * 1000 }));
vi.mock('@/lib/score/ahead', () => ({ keepRepertoireScores: m.keep }));
vi.mock('@/lib/connection', () => ({ onCellular: () => m.cellular }));
import { useRepertoirePrefetch } from '../useRepertoirePrefetch';

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(m, { native: true, cellular: false, choice: { auto: false, wifiOnly: false } });
  m.refresh.mockReset().mockResolvedValue(true);
  m.keep.mockReset().mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const run = async () => {
  renderHook(() => useRepertoirePrefetch('me', ['band-b', 'band-a']));
  await vi.advanceTimersByTimeAsync(7000);
};

describe('songs and setlists kept on the phone by themselves (partner, Dec 23)', () => {
  it('with "Automatic download" off too: every band of the account', async () => {
    await run();
    expect(m.refresh.mock.calls).toEqual([['me', 'band-a'], ['me', 'band-b']]);
  });
  it('"Wi-Fi only" is respected on mobile data', async () => {
    m.cellular = true;
    m.choice.wifiOnly = true;
    await run();
    expect(m.refresh).not.toHaveBeenCalled();
  });
  it('not on the web', async () => {
    m.native = false;
    await run();
    expect(m.refresh).not.toHaveBeenCalled();
  });
});

describe('the digital scores of the setlists kept (320)', () => {
  it('come down after them, for every band, with "Automatic download" on', async () => {
    m.choice.auto = true;
    await run();
    expect(m.keep.mock.calls.map((c) => c.slice(0, 2))).toEqual([['me', 'band-a'], ['me', 'band-b']]);
  });
  it('none is asked for with "Automatic download" off', async () => {
    await run();
    expect(m.refresh).toHaveBeenCalled();
    expect(m.keep).not.toHaveBeenCalled();
  });
  it('also when the setlists were read a while ago (Repertoire was opened); once they are here, asked again with the setlists or after 3 hours', async () => {
    m.choice.auto = true;
    m.refresh.mockResolvedValue(false);
    m.keep.mockResolvedValueOnce(false);
    await run();
    expect(m.keep).toHaveBeenCalledTimes(2);
    const again = async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(10);
    };
    // band-a's were not all here: tried again.
    await again();
    expect(m.keep.mock.calls.slice(2).map((c) => c[1])).toEqual(['band-a']);
    await again();
    expect(m.keep).toHaveBeenCalledTimes(3);
    m.refresh.mockResolvedValueOnce(true);
    await again();
    expect(m.keep).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(3 * 60 * 60 * 1000);
    await again();
    expect(m.keep).toHaveBeenCalledTimes(6);
  });
  it('they stop when the phone goes to mobile data with "Wi-Fi only", or the yes is taken back', async () => {
    m.choice = { auto: true, wifiOnly: true };
    await run();
    const may = m.keep.mock.calls[0][2];
    expect(may()).toBe(true);
    m.cellular = true;
    expect(may()).toBe(false);
    m.cellular = false;
    m.choice = { auto: false, wifiOnly: false };
    expect(may()).toBe(false);
  });
  it('one that fails doesn’t stop the other bands', async () => {
    m.choice.auto = true;
    m.keep.mockRejectedValueOnce(new Error('offline'));
    await run();
    expect(m.keep).toHaveBeenCalledTimes(2);
  });
});
