// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Main session, Dec 24: on a shared tablet a person's charts stayed after "Sign out".
const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-8222-222222222222';
const disk = vi.hoisted(() => ({ files: new Set<string>(), stuck: false, onRemove: null as null | (() => void) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' }, registerPlugin: () => ({}) }));
vi.mock('@capacitor/filesystem', () => {
  const missing = () => Object.assign(new Error('File does not exist.'), { code: 'OS-PLUG-FILE-0008' });
  const under = (path: string) => [...disk.files].filter((f) => f.startsWith(`${path}/`));
  return {
    Directory: { LibraryNoCloud: 'LIBRARY_NO_CLOUD' },
    Filesystem: {
      stat: async ({ path }: { path: string }) => {
        if (!disk.files.has(path) && !under(path).length) throw missing();
        return { size: 1 };
      },
      readdir: async ({ path }: { path: string }) => ({ files: [...new Set(under(path).map((f) => f.slice(path.length + 1).split('/')[0]))].map((name) => ({ name, type: 'x' })) }),
      rmdir: async ({ path }: { path: string }) => {
        if (disk.stuck) throw new Error('busy');
        if (!under(path).length) throw missing();
        under(path).forEach((f) => disk.files.delete(f));
        disk.onRemove?.();
      },
      writeFile: async ({ path }: { path: string }) => void disk.files.add(path),
      deleteFile: async ({ path }: { path: string }) => {
        if (disk.stuck && path.startsWith('live-pack')) throw new Error('busy');
        if (!disk.files.has(path)) throw missing();
        disk.files.delete(path);
      },
    },
  };
});
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async () => null, safeName: (n: string) => n }));

import { __resetDeviceAccount, deviceAccount, setDeviceAccount } from '../deviceAccount';
import { finishLeaving, LEFT_MARK, markLeaving, unmarkLeaving } from '../leftDevice';
import { getOfflineItem, LEGACY_MUTATION_QUEUE_KEY, setOfflineItem } from '../offline/storage';

const chart = (who: string) => `live-pack/${who}/f1-chart.pdf`;
const words = (who: string) => `bw:${who}:band:live_pack:e1`;
const unsent = (who: string) => `bw:offline_queue:${who}`;
const keep = async (who: string) => {
  disk.files.add(chart(who));
  await setOfflineItem(words(who), { songs: [1] });
  await setOfflineItem(unsent(who), [{ op: 'update' }]);
};

beforeEach(() => {
  localStorage.clear();
  disk.files.clear();
  disk.stuck = false;
  disk.onRemove = null;
  __resetDeviceAccount();
});

describe('what an account leaves on the device', () => {
  it('signed out: its charts and its copies go, its changes not sent stay', async () => {
    await keep(A);
    setDeviceAccount(A);
    await markLeaving();
    setDeviceAccount(null);
    await finishLeaving();
    expect([...disk.files]).toEqual([]);
    expect(await getOfflineItem(words(A))).toBeNull();
    expect(await getOfflineItem(unsent(A))).toEqual([{ op: 'update' }]);
  });

  it('the app closed halfway: the next opening ends it, nobody signed in', async () => {
    await keep(A);
    await markLeaving();
    __resetDeviceAccount(); // a new start
    await finishLeaving();
    expect([...disk.files]).toEqual([]);
    expect(await getOfflineItem(words(A))).toBeNull();
  });

  // Seen on Android: what localStorage took in the last seconds is lost when the app is closed.
  it('closed right after "Sign out", before localStorage reached the disk: the next opening ends it', async () => {
    await keep(A);
    await markLeaving();
    expect(localStorage.getItem(LEFT_MARK)).toBe('1');
    localStorage.removeItem(LEFT_MARK);
    __resetDeviceAccount();
    await finishLeaving();
    expect([...disk.files]).toEqual([]);
    expect(await getOfflineItem(words(A))).toBeNull();
  });

  it('two people, one tablet: the second one signs in and the first one’s things go, theirs stay', async () => {
    await keep(A);
    await keep(B);
    await markLeaving();
    __resetDeviceAccount();
    setDeviceAccount(B);
    await finishLeaving();
    expect([...disk.files]).toEqual([chart(B)]);
    expect(await getOfflineItem(words(A))).toBeNull();
    expect(await getOfflineItem(unsent(A))).toEqual([{ op: 'update' }]);
    expect(await getOfflineItem(words(B))).toEqual({ songs: [1] });
    // Done with: a start with nobody in removes nothing of B's.
    __resetDeviceAccount();
    await finishLeaving();
    expect([...disk.files]).toEqual([chart(B)]);
  });

  it('a second person comes in while the first one’s are being removed: theirs are never touched', async () => {
    await keep(A);
    disk.onRemove = () => {
      setDeviceAccount(B);
      disk.files.add(chart(B));
    };
    await markLeaving();
    setDeviceAccount(null);
    await finishLeaving();
    await finishLeaving();
    expect([...disk.files]).toEqual([chart(B)]);
  });

  it('they come in while the copies are being cleared: theirs stay', async () => {
    await keep(A);
    await keep(B);
    await markLeaving();
    setDeviceAccount(null);
    const remove = localStorage.removeItem.bind(localStorage);
    // The first thing the clear removes is the old queue, then it looks at every key.
    const spy = vi.spyOn(localStorage, 'removeItem').mockImplementation((k: string) => {
      if (k === LEGACY_MUTATION_QUEUE_KEY) setDeviceAccount(B);
      remove(k);
    });
    await finishLeaving();
    spy.mockRestore();
    expect(deviceAccount()).toBe(B);
    expect(await getOfflineItem(words(A))).toBeNull();
    expect(await getOfflineItem(words(B))).toEqual({ songs: [1] });
  });

  it('a file still coming down when the page was left: the next opening takes it off', async () => {
    await keep(A);
    await markLeaving();
    setDeviceAccount(null);
    await finishLeaving(true);
    disk.files.add(chart(A)); // the phone ended the download by itself
    __resetDeviceAccount();
    await finishLeaving();
    expect([...disk.files]).toEqual([]);
  });

  it('a mark left with somebody signed in never takes their copies at a later start', async () => {
    await keep(A);
    await keep(B);
    await markLeaving();
    __resetDeviceAccount();
    setDeviceAccount(B);
    disk.stuck = true;
    await finishLeaving();
    disk.stuck = false;
    __resetDeviceAccount();
    await finishLeaving();
    expect([...disk.files]).toContain(chart(B));
  });

  it('a folder that would not go is tried again at the next opening', async () => {
    await keep(A);
    await markLeaving();
    setDeviceAccount(null);
    disk.stuck = true;
    await finishLeaving();
    expect([...disk.files]).toContain(chart(A));
    disk.stuck = false;
    __resetDeviceAccount();
    await finishLeaving();
    expect([...disk.files]).toEqual([]);
  });

  it('no session found at the start, and nobody signed out: the copies for the gig stay', async () => {
    await keep(A);
    setDeviceAccount(null);
    await finishLeaving();
    await markLeaving();
    await unmarkLeaving(); // a sign-out that failed
    await finishLeaving();
    expect([...disk.files]).toEqual([chart(A)]);
    expect(await getOfflineItem(words(A))).toEqual({ songs: [1] });
  });
});
