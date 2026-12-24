import { beforeEach, describe, expect, it } from 'vitest';
import { clearOldScorePhotos, clearScorePhotos, dropDraft, DRAFT_HOURS, loadDraft, saveDraft, type Draft } from '../draft';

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
  bandId: 'b1', songTitle: 'Porch Light', startedAt: Date.now(), rights: true, jobId: 'j1', results: [], check: null,
  pages: [{ id: 'p1', jpeg: new Uint8Array([1, 2, 3]).buffer, width: 10, height: 20, problems: [] }], ...more,
});

beforeEach(() => {
  rows.clear();
  opened = 0;
  localStorage.clear();
  Object.defineProperty(globalThis, 'indexedDB', { value: fake, configurable: true });
});

describe('work in progress stays on this device', () => {
  it('comes back for the same person, band and song only', async () => {
    expect(await saveDraft('u1', draft())).toBe(true);
    expect((await loadDraft('u1', 'b1', 'Porch Light'))?.pages[0].width).toBe(10);
    expect(await loadDraft('u2', 'b1', 'Porch Light')).toBeNull();
    expect(await loadDraft('u1', 'b1', 'Another')).toBeNull();
    expect(await loadDraft('u1', 'b2', 'Porch Light')).toBeNull();
  });
  it('is gone once accepted or discarded, and a save on its way does not bring it back', async () => {
    void saveDraft('u1', draft());
    await dropDraft('u1');
    expect(rows.size).toBe(0);
  });
  it('is deleted after two days', async () => {
    await saveDraft('u1', draft({ startedAt: Date.now() - (DRAFT_HOURS + 1) * HOUR }));
    expect(await loadDraft('u1', 'b1', 'Porch Light')).toBeNull();
    expect(rows.size).toBe(0);
  });
  it('the start of the app deletes only what is past its two days', async () => {
    await saveDraft('u1', draft());
    await clearOldScorePhotos(Date.now() + (DRAFT_HOURS - 1) * HOUR);
    expect(rows.size).toBe(1);
    await clearOldScorePhotos(Date.now() + (DRAFT_HOURS + 1) * HOUR);
    expect(rows.size).toBe(0);
  });
  it('sign-out deletes everyone’s, and opens nothing when there is nothing', async () => {
    await clearScorePhotos();
    expect(opened).toBe(0);
    await saveDraft('u1', draft());
    await saveDraft('u2', draft());
    await clearScorePhotos();
    expect(rows.size).toBe(0);
  });
  it('a device that keeps nothing is no reason to stop', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    expect(await saveDraft('u1', draft())).toBe(false);
    expect(await loadDraft('u1', 'b1', 'Porch Light')).toBeNull();
    await expect(dropDraft('u1')).resolves.toBeUndefined();
  });
});
