// @vitest-environment jsdom
/** Offline study, Dec 24: what had just been on screen said "couldn't load" or "nothing yet" with no signal. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keptStore } from './keptStore';
vi.mock('../storage', async () => (await import('./keptStore')).storageMock());
import { COPY_MAX_AGE_MS, keepCopy, keptRead, readCopy } from '../keptCopy';
import { __resetDeviceAccount, setDeviceAccount } from '../../deviceAccount';

const settle = () => new Promise((r) => setTimeout(r, 0));
const ok = (data: unknown) => async () => ({ data, error: null });
const failed = (error: unknown) => async () => ({ data: null, error });
const NO_SIGNAL = { message: 'TypeError: Failed to fetch', code: '' };

beforeEach(() => {
  keptStore.clear();
  setDeviceAccount('me');
});
afterEach(() => __resetDeviceAccount());

describe('keptRead', () => {
  it('a page not opened for two months: its copy goes, the others stay', async () => {
    setDeviceAccount('someone');
    keptStore.set('bw:someone:b1:kept:lineup:old', { v: [], at: Date.now() - COPY_MAX_AGE_MS - 1 });
    keptStore.set('bw:someone:b1:kept:lineup:new', { v: [], at: Date.now() - 1000 });
    keptStore.set('bw:me:b1:kept:lineup:old', { v: [], at: 1 });
    await keepCopy('subs', 'b1', []);
    await settle();
    expect([...keptStore.keys()].sort()).toEqual(['bw:me:b1:kept:lineup:old', 'bw:someone:b1:kept:lineup:new', 'bw:someone:b1:kept:subs']);
  });
  it('no signal: the last answer, with when it is from', async () => {
    const before = Date.now();
    expect((await keptRead('subs', 'b1', ok(['Marta']))).savedAt).toBeUndefined();
    await settle();
    const res = await keptRead('subs', 'b1', failed(NO_SIGNAL));
    expect(res).toMatchObject({ data: ['Marta'], error: null });
    expect(res.savedAt).toBeGreaterThanOrEqual(before);
  });

  it('a read that throws, and the iPhone\'s own words for no signal', async () => {
    await keptRead('subs', 'b1', ok(['Marta']));
    await settle();
    expect((await keptRead('subs', 'b1', async (): Promise<{ data: unknown; error: unknown }> => { throw new TypeError('Failed to fetch'); })).data).toEqual(['Marta']);
    expect((await keptRead('subs', 'b1', failed({ message: 'TypeError: Caricamento non riuscito' }))).data).toEqual(['Marta']);
  });

  it('never read on this device: the error, not an empty list', async () => {
    expect(await keptRead('subs', 'b1', failed(NO_SIGNAL))).toEqual({ data: null, error: NO_SIGNAL });
  });

  it('the server answered with an error of its own: that is not "no signal"', async () => {
    await keptRead('subs', 'b1', ok(['Marta']));
    await settle();
    const wrong = { message: 'column does not exist', code: '42703' };
    expect(await keptRead('subs', 'b1', failed(wrong))).toEqual({ data: null, error: wrong });
  });

  it('not allowed any more: the copy goes, it does not come back with no signal', async () => {
    await keptRead('subs', 'b1', ok(['Marta']));
    await settle();
    await keptRead('subs', 'b1', failed({ message: 'permission denied', code: '42501' }));
    await settle();
    expect((await keptRead('subs', 'b1', failed(NO_SIGNAL))).data).toBeNull();
  });

  it('one band and one person never see another\'s', async () => {
    await keptRead('subs', 'b1', ok(['Marta']));
    await settle();
    expect((await keptRead('subs', 'b2', failed(NO_SIGNAL))).data).toBeNull();
    setDeviceAccount('someone-else');
    expect((await keptRead('subs', 'b1', failed(NO_SIGNAL))).data).toBeNull();
  });

  it('somebody else signed in while it was read: nothing is kept for them', async () => {
    await keptRead('subs', 'b1', async () => {
      setDeviceAccount('someone-else');
      return { data: ['Marta'], error: null };
    });
    await settle();
    expect(keptStore.size).toBe(0);
  });

  it('an older answer that comes late does not replace the newer one', async () => {
    let late!: (v: { data: string[]; error: null }) => void;
    const old = keptRead('subs', 'b1', () => new Promise<{ data: string[]; error: null }>((r) => (late = r)));
    await keptRead('subs', 'b1', ok(['Marta', 'Luis']));
    late({ data: ['Marta'], error: null });
    await old;
    await settle();
    expect((await readCopy('subs', 'b1'))?.value).toEqual(['Marta', 'Luis']);
  });

  it('a real answer is on the page already: the copy never takes back what was done on it', async () => {
    await keptRead('subs', 'b1', ok(['Marta']));
    await settle();
    expect(await keptRead('subs', 'b1', failed(NO_SIGNAL), () => true)).toEqual({ data: null, error: NO_SIGNAL });
  });

  it('signed out: nothing is kept', async () => {
    setDeviceAccount(null);
    await keepCopy('subs', 'b1', ['Marta']);
    expect(keptStore.size).toBe(0);
  });
});
