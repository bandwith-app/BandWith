import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const m = vi.hoisted(() => ({ native: true, cellular: false, choice: { auto: false, wifiOnly: false }, refresh: vi.fn(async () => true) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => m.native } }));
vi.mock('@/lib/appResume', () => ({ onAppResume: () => () => {} }));
vi.mock('@/lib/livePackConsent', () => ({ LIVE_PACK_CHOICE_EVENT: 'x', readChoice: () => m.choice }));
vi.mock('@/lib/offline/repertoire', () => ({ refreshKeptRepertoire: m.refresh }));
vi.mock('../useLivePackPrefetch', () => ({ onCellular: () => m.cellular }));
import { useRepertoirePrefetch } from '../useRepertoirePrefetch';

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(m, { native: true, cellular: false, choice: { auto: false, wifiOnly: false } });
  m.refresh.mockClear();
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
