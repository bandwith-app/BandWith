import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const m = vi.hoisted(() => ({ native: true, cellular: false, choice: { auto: false, wifiOnly: false }, refresh: vi.fn(async () => true),
  keep: vi.fn(async (_u: string, _b: string, _ids: string[], _may?: () => boolean) => true), kept: null as unknown }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => m.native } }));
vi.mock('@/lib/appResume', () => ({ onAppResume: () => () => {} }));
vi.mock('@/lib/livePackConsent', () => ({ LIVE_PACK_CHOICE_EVENT: 'x', readChoice: () => m.choice }));
vi.mock('@/lib/offline/repertoire', () => ({ refreshKeptRepertoire: m.refresh, readRepertoire: async () => m.kept }));
vi.mock('@/lib/score/store', () => ({ keepScores: m.keep }));
vi.mock('@/lib/connection', () => ({ onCellular: () => m.cellular }));
import { useRepertoirePrefetch } from '../useRepertoirePrefetch';

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(m, { native: true, cellular: false, choice: { auto: false, wifiOnly: false } });
  m.refresh.mockReset().mockResolvedValue(true);
  m.keep.mockReset().mockResolvedValue(true);
  m.kept = { songs: [], savedAt: 1, setlists: [{ id: 'sl1', rows: [{ song_id: 's1' }, { song_id: 's2' }] }, { id: 'sl2', rows: [{ song_id: 's2' }, { song_id: 's3' }] }, { id: 'sl3' }] };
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
  it('come down after them, each song once, with "Automatic download" on', async () => {
    m.choice.auto = true;
    await run();
    expect(m.keep.mock.calls.map((c) => c.slice(0, 3))).toEqual([['me', 'band-a', ['s1', 's2', 's3']], ['me', 'band-b', ['s1', 's2', 's3']]]);
  });
  it('none is asked for with "Automatic download" off', async () => {
    await run();
    expect(m.refresh).toHaveBeenCalled();
    expect(m.keep).not.toHaveBeenCalled();
  });
  it('nor when the setlists were not read again', async () => {
    m.choice.auto = true;
    m.refresh.mockResolvedValue(false);
    await run();
    expect(m.keep).not.toHaveBeenCalled();
  });
  it('they stop when the phone goes to mobile data with "Wi-Fi only", or the yes is taken back', async () => {
    m.choice = { auto: true, wifiOnly: true };
    await run();
    const may = m.keep.mock.calls[0][3]!;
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
