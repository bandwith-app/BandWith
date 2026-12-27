import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

const m = vi.hoisted(() => ({ native: true, cellular: false, change: null as null | (() => void), choice: { auto: false, wifiOnly: false }, refresh: vi.fn(async () => true),
  keep: vi.fn(async (_u: string, _b: string, _may: () => boolean) => true), kept: true, staff: vi.fn(async () => true) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => m.native } }));
vi.mock('@/lib/appResume', () => ({ onAppResume: () => () => {} }));
vi.mock('@/lib/livePackConsent', () => ({ LIVE_PACK_CHOICE_EVENT: 'x', readChoice: () => m.choice, waitsForWifi: () => m.choice.wifiOnly && m.cellular }));
const rep = vi.hoisted(() => ({ kept: {} as Record<string, { songs: unknown[]; setlists: { id: string; rows: { id: string; song_id: string }[] }[]; savedAt: number }>, songs: [] as unknown[] }));
vi.mock('@/lib/offline/repertoire', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/offline/repertoire')>()),
  refreshKeptRepertoire: m.refresh,
  readRepertoire: async (_u: string, b: string) => rep.kept[b] ?? null,
  keepRepertoire: async (_u: string, b: string, v: never) => void (rep.kept[b] = v),
}));
vi.mock('@/lib/services/songs', () => ({ getSetlist: async () => ({ data: { songs: rep.songs }, error: null }) }));
vi.mock('@/lib/score/ahead', () => ({ keepRepertoireScores: m.keep, keepRepertoireStaff: m.staff, scoresKeptSince: () => () => m.kept }));
vi.mock('@/lib/connection', () => ({ onConnectionChange: (fn: () => void) => ((m.change = fn), () => undefined) }));
import { useRepertoirePrefetch } from '../useRepertoirePrefetch';

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(m, { native: true, cellular: false, choice: { auto: false, wifiOnly: false } });
  m.refresh.mockReset().mockResolvedValue(true);
  m.kept = true;
  m.staff.mockClear();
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
  it('"Wi-Fi only", back on Wi-Fi: they are read then, and the next band waits when it goes again', async () => {
    m.cellular = true;
    m.choice.wifiOnly = true;
    await run();
    m.cellular = false;
    m.refresh.mockImplementationOnce(async () => (m.cellular = true));
    m.change!();
    await vi.advanceTimersByTimeAsync(10);
    expect(m.refresh.mock.calls).toEqual([['me', 'band-a']]);
  });
  it('"Wi-Fi only", the Wi-Fi comes back while a round goes: another one follows', async () => {
    m.choice.wifiOnly = true;
    let end: (v: boolean) => void = () => undefined;
    m.refresh.mockImplementationOnce(() => new Promise<boolean>((r) => (end = r)));
    await run();
    expect(m.refresh).toHaveBeenCalledTimes(1);
    m.cellular = true;
    m.change!();
    m.cellular = false;
    m.change!();
    const before = m.refresh.mock.calls.length;
    end(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(m.refresh.mock.calls.filter((c) => (c as unknown[])[1] === 'band-a').length).toBe(before + 1);
  });
  it('in a browser too, the text only (journeys, Dec 26: offline it had only the lists opened there)', async () => {
    m.native = false;
    m.choice.auto = true;
    await run();
    await vi.advanceTimersByTimeAsync(1000);
    expect(m.refresh.mock.calls).toEqual([['me', 'band-a'], ['me', 'band-b']]);
    expect(m.keep).not.toHaveBeenCalled();
    // With what draws their phrases: the apps carry it inside.
    expect(m.staff.mock.calls).toEqual([['me', 'band-a'], ['me', 'band-b']]);
  });
  it('in a browser asked to save data: nothing by itself', async () => {
    m.native = false;
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    await run();
    await vi.advanceTimersByTimeAsync(1000);
    delete (navigator as { connection?: unknown }).connection;
    expect(m.refresh).not.toHaveBeenCalled();
  });
  it('the band in use first', async () => {
    renderHook(() => useRepertoirePrefetch('me', ['band-a', 'band-c', 'band-b'], 'band-c'));
    await vi.advanceTimersByTimeAsync(7000);
    expect(m.refresh.mock.calls.map((c) => (c as unknown[])[1])).toEqual(['band-c', 'band-a', 'band-b']);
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
  it('also when the setlists were read a while ago (Repertoire was opened)', async () => {
    m.choice.auto = true;
    m.refresh.mockResolvedValue(false);
    await run();
    expect(m.keep).toHaveBeenCalledTimes(2);
  });
  it('"Delete all" while one band’s come down stops the next bands too', async () => {
    m.choice.auto = true;
    m.keep.mockImplementationOnce(async () => (m.kept = false));
    await run();
    expect(m.keep).toHaveBeenCalledTimes(1);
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
  it('an order made in Live has reached the server: the setlist kept here has it at once', async () => {
    const row = (id: string) => ({ id, song_id: `song-${id}` });
    rep.kept = { 'band-a': { songs: [], setlists: [{ id: 'other', rows: [] }], savedAt: 1 }, 'band-b': { songs: [], setlists: [{ id: 'sl', rows: [row('a'), row('b')] }], savedAt: 1 } };
    rep.songs = [{ ...row('b'), song: { title: 'Night Ferry' } }, row('a')];
    await run();
    window.dispatchEvent(new CustomEvent('bw:setlist-order-saved', { detail: { setlistId: 'sl' } }));
    await vi.advanceTimersByTimeAsync(10);
    expect(rep.kept['band-b'].setlists[0].rows.map((r) => r.id)).toEqual(['b', 'a']);
    expect(rep.kept['band-b'].setlists[0].rows[0]).not.toHaveProperty('song');
  });
});
