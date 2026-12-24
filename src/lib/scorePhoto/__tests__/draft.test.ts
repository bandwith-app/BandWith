import { beforeEach, describe, expect, it } from 'vitest';
import { clearOldScorePhotos, clearScorePhotos, DRAFT_HOURS, draftBox, type Draft } from '../draft';

/** Just enough IndexedDB: one store, answers a moment later, as the real one. */
const rows = new Map<string, unknown>();
let opened = 0;
const later = (f: () => void) => setTimeout(f, 0);
const fake = {
  open() {
    opened++;
    const req: Record<string, unknown> = {};
    req.result = {
      close: () => undefined,
      createObjectStore: () => undefined,
      transaction: () => {
        const tx: Record<string, unknown> = {};
        const done = <R,>(result: R) => (later(() => (tx.oncomplete as () => void)()), { result });
        tx.objectStore = () => ({
          get: (k: string) => done(rows.get(k)),
          put: (v: unknown, k: string) => done(rows.set(k, structuredClone(v)) && k),
          delete: (k: string) => done(void rows.delete(k)),
          clear: () => done(void rows.clear()),
          getAllKeys: () => done([...rows.keys()]),
        });
        return tx;
      },
    };
    later(() => (req.onsuccess as () => void)());
    return req;
  },
};

const HOUR = 3600_000;
const draft = (more: Partial<Draft> = {}): Draft => ({
  startedAt: Date.now(), rights: true, jobs: [{ id: 'j1', pages: ['p1'] }], results: {}, check: null,
  pages: [{ id: 'p1', jpeg: new Uint8Array([1, 2, 3]).buffer, width: 10, height: 20, problems: [] }], ...more,
});
const has = async (owner: string, band: string, song: string) => (await draftBox(owner, band, song).load()).state === 'found';

beforeEach(() => {
  rows.clear();
  opened = 0;
  localStorage.clear();
  Object.defineProperty(globalThis, 'indexedDB', { value: fake, configurable: true });
});

describe('work in progress stays on this device', () => {
  it('comes back for the same person, band and song only', async () => {
    expect(await draftBox('u1', 'b1', 's1').save(draft())).toBe(true);
    const back = await draftBox('u1', 'b1', 's1').load();
    expect(back.state === 'found' && back.draft.pages[0].width).toBe(10);
    for (const of of [['u2', 'b1', 's1'], ['u1', 'b1', 's2'], ['u1', 'b2', 's1']] as const) expect(await has(of[0], of[1], of[2])).toBe(false);
  });
  it('another song has its own: opening, finishing or deleting one leaves the other', async () => {
    const one = draftBox('u1', 'b1', 's1');
    const two = draftBox('u1', 'b1', 's2');
    await one.save(draft());
    await two.load();
    await two.save(draft());
    await two.drop();
    expect(await has('u1', 'b1', 's1')).toBe(true);
    expect(await has('u1', 'b1', 's2')).toBe(false);
  });
  it('is gone once accepted or discarded, also when a save was on its way', async () => {
    const box = draftBox('u1', 'b1', 's1');
    void box.save(draft());
    await box.drop();
    expect(rows.size).toBe(0);
    await clearScorePhotos();
    expect(localStorage.length).toBe(0);
  });
  it('is deleted after two days', async () => {
    const box = draftBox('u1', 'b1', 's1');
    await box.save(draft({ startedAt: Date.now() - (DRAFT_HOURS + 1) * HOUR }));
    expect((await box.load()).state).toBe('none');
    expect(rows.size).toBe(0);
  });
  it('the start of the app deletes only what is past its two days', async () => {
    const now = Date.now();
    await draftBox('u1', 'b1', 'new').save(draft());
    await draftBox('u1', 'b1', 'old').save(draft({ startedAt: now - 40 * HOUR }));
    await clearOldScorePhotos(now + 7 * HOUR);
    expect(rows.size).toBe(2);
    await clearOldScorePhotos(now + 9 * HOUR);
    expect(await has('u1', 'b1', 'new')).toBe(true);
    expect(rows.size).toBe(1);
    await clearOldScorePhotos(now + (DRAFT_HOURS + 1) * HOUR);
    expect(rows.size).toBe(0);
  });
  it('sign-out deletes everyone’s, and opens nothing when there is nothing', async () => {
    await clearScorePhotos();
    expect(opened).toBe(0);
    await draftBox('u1', 'b1', 's1').save(draft());
    await draftBox('u2', 'b1', 's1').save(draft());
    await clearScorePhotos();
    expect(rows.size).toBe(0);
  });
  it('a screen still open at sign-out writes nothing after it', async () => {
    const box = draftBox('u1', 'b1', 's1');
    await box.save(draft());
    const out = clearScorePhotos();
    expect(await box.save(draft())).toBe(false);
    await out;
    expect(rows.size).toBe(0);
  });
  it('a device that keeps nothing is no reason to stop; one that can’t open what it has says so', async () => {
    const box = draftBox('u1', 'b1', 's1');
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    expect((await box.load()).state).toBe('none');
    expect(await box.save(draft())).toBe(false);
    expect((await box.load()).state).toBe('error');
    await expect(box.drop()).resolves.toBeUndefined();
  });
});
