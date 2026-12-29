import { beforeEach, describe, expect, it, vi } from 'vitest';

// Dec 28: the files made on the device (another key, the click on the right) stayed after "Sign out".
const disk = vi.hoisted(() => ({ rows: new Map<string, { sign: string }>(), broken: false }));
const answer = (run: () => unknown) => {
  const r = { result: undefined as unknown, error: null as Error | null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) };
  setTimeout(() => {
    try {
      r.result = run();
      r.onsuccess?.();
    } catch (e) {
      r.error = e as Error;
      r.onerror?.();
    }
  }, 0);
  return r;
};
const files = {
  get: (k: string) => answer(() => disk.rows.get(k)),
  getAll: () => answer(() => [...disk.rows.values()]),
  getAllKeys: () => answer(() => [...disk.rows.keys()]),
  put: (v: { sign: string }) => answer(() => void disk.rows.set(v.sign, v)),
  delete: (k: string) =>
    answer(() => {
      if (disk.broken) throw new Error('busy');
      disk.rows.delete(k);
    }),
};
vi.stubGlobal('indexedDB', { open: () => answer(() => ({ close: () => {}, transaction: () => ({ objectStore: () => files }) })) });
const sound = vi.hoisted(() => ({ read: null as null | (() => void) }));
vi.mock('../sound', () => ({
  forgetTrack: () => {},
  decodeTrack: () => new Promise((r) => (sound.read = () => r({ ms: 1000, buffer: { sampleRate: 8000, length: 8000, numberOfChannels: 1, getChannelData: () => new Float32Array(8000) } }))),
  musicSide: () => new Float32Array(8000),
}));

import { __resetDeviceAccount, setDeviceAccount } from '../../deviceAccount';
import { clearMadeFiles, keepFile, keptFile, madeSpace } from '../store';
import { mixed } from '../mix';

const song = new Blob(['x']);
beforeEach(() => {
  disk.rows.clear();
  disk.broken = false;
  __resetDeviceAccount();
  setDeviceAccount('A');
});

describe('the files made on the device', () => {
  it('are found by the account they were made for, never by the next one', async () => {
    await keepFile('song', song, 'A');
    expect(await keptFile('song')).toBeTruthy();
    setDeviceAccount('B');
    expect(await keptFile('song')).toBeNull();
    setDeviceAccount(null);
    expect(await keptFile('song')).toBeNull();
  });

  it('their room is counted, for this account only', async () => {
    await keepFile('song', new Blob(['1234']), 'A');
    disk.rows.set('B/other', { sign: 'B/other', bytes: 100 } as never);
    expect(await madeSpace()).toBe(4);
  });

  it('signed out: all of them go', async () => {
    await keepFile('song', song, 'A');
    setDeviceAccount(null);
    expect(await clearMadeFiles()).toBe(true);
    expect(disk.rows.size).toBe(0);
  });

  it('another account in: the ones of whoever was here go, its own stay', async () => {
    await keepFile('song', song, 'A');
    setDeviceAccount('B');
    await keepFile('song', song, 'B');
    expect(await clearMadeFiles('B')).toBe(true);
    expect(await keptFile('song')).toBeTruthy();
    expect(disk.rows.size).toBe(1);
  });

  it('one that would not go is said, so it is tried again', async () => {
    await keepFile('song', song, 'A');
    setDeviceAccount(null);
    disk.broken = true;
    expect(await clearMadeFiles()).toBe(false);
  });

  it('one still being made when its account signs out is not kept, nor given to the next one', async () => {
    const how = { plan: null, meter: { time: '4/4' }, shift: 0, split: true } as never;
    const job = mixed('song', async () => new ArrayBuffer(8), how);
    await vi.waitFor(() => expect(sound.read).toBeTruthy());
    setDeviceAccount(null);
    await clearMadeFiles();
    sound.read!();
    await job;
    expect(disk.rows.size).toBe(0);
    setDeviceAccount('B');
    expect(mixed('song', async () => new ArrayBuffer(8), how)).not.toBe(job);
  });
});
