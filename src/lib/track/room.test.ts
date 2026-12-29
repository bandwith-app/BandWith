/**
 * A gig longer than the room for made files (review 2.1, screens, 5): the setlist's files are never dropped for a later
 * one, what doesn't fit isn't said ready but is made as the gig goes on, and 'ready' is what is really kept.
 */
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { songMeter } from '@/lib/meter';

vi.mock('../deviceAccount', () => ({ deviceAccount: () => 'me', onDeviceAccountLeaves: () => () => {} }));

import { keepFile, keptFile } from './store';
import { preparer, type Make, type MixJob, type There } from './prepare';
import { signOf } from './playing';

/** Only what store.ts asks of IndexedDB. */
function fakeIndexedDB() {
  const rows = new Map<string, any>();
  const later = <T>(result: T) => {
    const r: any = { result, onsuccess: null };
    queueMicrotask(() => r.onsuccess?.());
    return r;
  };
  const store = {
    get: (k: string) => later(rows.get(k)),
    put: (v: any) => later(void rows.set(v.sign, v)),
    getAll: () => later([...rows.values()]),
    getAllKeys: () => later([...rows.keys()]),
    delete: (k: string) => later(void rows.delete(k)),
    clear: () => later(void rows.clear()),
  };
  return { rows, indexedDB: { open: () => later({ transaction: () => ({ objectStore: () => store }), close: () => {}, createObjectStore: () => {} }) } };
}

const meter = songMeter({ timeSignature: '4/4', chart: null });
const job = (n: number): MixJob => ({ ref: `s${n}`, songId: `s${n}`, how: { plan: null, shift: -2, meter, split: false } });
const set = Array.from({ length: 35 }, (_, i) => job(i + 1));
/** The setlist from the song in front on, then the ones played. */
const from = (i: number) => [...set.slice(i), ...set.slice(0, i)];
const kept = async (j: MixJob) => !!(await keptFile(signOf(j.ref, j.how)));
const MB40 = { size: 40_000_000 } as Blob;

let db: ReturnType<typeof fakeIndexedDB>;
let made: string[];
let clock: number;
beforeEach(() => {
  db = fakeIndexedDB();
  made = [];
  clock = 0;
  vi.stubGlobal('indexedDB', db.indexedDB);
  vi.spyOn(Date, 'now').mockImplementation(() => ++clock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const there: There = (j) => kept(j);
/** As prepare.ts makes them, without the sound: kept, then said. */
const make: Make = async (j) => {
  made.push(j.ref);
  await keepFile(signOf(j.ref, j.how), MB40, 'me');
  return 'ready';
};
/** Until it has nothing more to make. */
async function settle() {
  let n = -1;
  while (n !== made.length) {
    n = made.length;
    await new Promise((r) => setTimeout(r, 15));
  }
}
const said = async (its: ReturnType<typeof preparer>) => {
  const wrong: string[] = [];
  for (const j of set) if (its.state(j) === 'ready' && !(await kept(j))) wrong.push(j.ref);
  return wrong;
};

describe('35 songs of 40 MB, room for 30', () => {
  it('the first songs keep their files; what doesn’t fit is not said ready', async () => {
    const its = preparer(() => {}, make, there);
    its.want(set);
    await settle();
    expect(await said(its)).toEqual([]);
    for (const j of set.slice(0, 30)) expect(await kept(j), j.ref).toBe(true);
    expect(set.slice(30).map((j) => its.state(j))).toEqual(['later', 'preparing', 'preparing', 'preparing', 'preparing']);
    // One try past the room, not one for each song left.
    expect(made).toHaveLength(31);
    expect(its.full()).toBe(true);
  });

  it('as the gig goes on the next ones are made, and the songs played go first', async () => {
    const its = preparer(() => {}, make, there);
    for (let i = 0; i < 35; i++) {
      its.want(from(i));
      await settle();
      expect(its.state(set[i]), set[i].ref).toBe('ready');
      expect(await said(its)).toEqual([]);
      // Everything near ahead is there.
      for (const j of set.slice(i, i + 5)) expect(await kept(j), `${j.ref} at ${set[i].ref}`).toBe(true);
    }
  });

  it('a file gone from the store is no longer ready, and is made again', async () => {
    const its = preparer(() => {}, make, there);
    its.want(set.slice(0, 3));
    await settle();
    db.rows.delete(`me/${signOf('s2', set[1].how)}`);
    its.want(set.slice(0, 3));
    await settle();
    expect(made.filter((r) => r === 's2')).toHaveLength(2);
    expect(await kept(set[1])).toBe(true);
  });

  it('a file for something else (a Play from the song page) never takes the setlist’s room', async () => {
    const its = preparer(() => {}, make, there);
    its.want(set);
    await settle();
    await keepFile('other', MB40, 'me');
    for (const j of set.slice(0, 30)) expect(await kept(j), j.ref).toBe(true);
    expect(await keptFile('other')).toBeNull();
  });
});
