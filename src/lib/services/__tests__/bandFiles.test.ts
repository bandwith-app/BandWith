/**
 * Audit 12-15 D-20: the band's files service. A row that fails takes its
 * stored file back out; offline the last list seen on this phone answers;
 * only the band's own sb://band-files refs open.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  // A server answer has a code (RLS 42501…: nothing saved); a lost
  // connection has none and status 0 (it may have saved).
  insertError: null as null | { message: string; code?: string },
  // Re-review 10: what the insert answers instead of the saved row.
  insertResult: null as null | { data: unknown; error: null; status: number },
  inserted: null as null | { ref: string; name?: string },
  listError: null as null | { message: string },
  // Re-review 8 (12-17): what an empty-body error answers (502: message ''; 404: no data, no error).
  listResult: null as null | { data: unknown; error: null | { message: string }; count?: number | null },
  removed: [] as string[][],
  uploaded: [] as string[],
  // H6 (Codex 12-17): the order of the delete's steps, and storage failing.
  steps: [] as string[],
  removeErrors: [] as Array<null | { message: string }>,
  removeThrows: false,
  // Re-review 12-17: Storage's delete policy refusing returns no error and
  // an empty list; `stored` says whether the object is still there.
  refuse: false,
  stored: true,
  // Re-review 2 (12-17): the row lookup by ref before a rollback removal.
  refLookup: { data: [] as unknown[] | null, error: null as null | { message: string } },
  rowDelete: { data: [{ id: 'f1' }] as unknown[] | null, error: null as null | { message: string } },
  // Re-review 3 (12-17): what Storage lists in the band's folder.
  objects: [] as Array<{ id: string | null; name: string; created_at: string | null }>,
  listCalls: 0,
  // Re-review 14: a list read held until released.
  listGate: null as null | Promise<void>,
  updateResult: null as null | { data: unknown; error: null | { message: string } },
  // Re-review 22: the device's copy read held until released.
  offlineGate: null as null | Promise<void>,
  // Re-review 23: the insert's answer held until released.
  insertGate: null as null | Promise<void>,
  // Re-review 24: update answers held, one gate per call, in order.
  updateGates: [] as Array<Promise<void> | null>,
  updateResults: [] as Array<{ data: unknown; error: null | { message: string } } | null>,
  // Re-review 25: the device's copy can't be written.
  failWrite: false,
  rows: [{ id: 'f1', band_id: 'b1', name: 'W-9.pdf', ref: 'sb://band-files/b1/f1-w-9.pdf', created_at: '2026-12-01T10:00:00Z' }],
}));
vi.mock('../../supabase', () => {
  const chain = (table: string) => {
    const c: any = {
      select: () => c,
      eq: () => c,
      limit: () => Promise.resolve(db.refLookup),
      order: () => {
        const res = db.listResult ? db.listResult : db.listError ? { data: null, error: db.listError } : { data: db.rows, error: null, count: db.rows.length };
        const gate = db.listGate;
        db.listGate = null;
        return gate ? gate.then(() => res) : Promise.resolve(res);
      },
      insert: (row: { ref: string; name?: string }) => ((db.inserted = row), c),
      update: () => {
        const gate = db.updateGates.shift() ?? null;
        const result = db.updateResults.shift() ?? null;
        const u: any = { eq: () => u, select: () => (gate ?? Promise.resolve()).then(() => result ?? db.updateResult ?? { data: [{ id: 'f1' }], error: null }) };
        return u;
      },
      delete: () => {
        db.steps.push('row');
        const d: any = { eq: () => d, select: () => Promise.resolve(db.rowDelete) };
        return d;
      },
      single: () =>
        (db.insertGate ?? Promise.resolve()).then(() =>
          db.insertResult ??
            (db.insertError
              ? { data: null, error: db.insertError, status: db.insertError.code ? 403 : 0 }
              : { data: { id: 'new', band_id: 'b1', name: db.inserted?.name ?? 'Stage plot.pdf', ref: db.inserted?.ref }, error: null, status: 201 }),
        ),
    };
    void table;
    return c;
  };
  return {
    supabase: {
      from: chain,
      storage: {
        from: () => ({
          upload: async (path: string) => (db.uploaded.push(path), { error: null }),
          remove: async (paths: string[]) => {
            db.steps.push('object');
            db.removed.push(paths);
            if (db.removeThrows) throw new TypeError('Failed to fetch');
            const error = db.removeErrors.length ? db.removeErrors.shift()! : null;
            if (error) return { data: null, error };
            return db.refuse ? { data: [], error: null } : { data: [{ name: paths[0] }], error: null };
          },
          list: async () => (db.listCalls++, { data: db.objects, error: null }),
          info: async () =>
            db.stored ? { data: { name: 'x' }, error: null } : { data: null, error: { message: 'Object not found', statusCode: '404' } },
          createSignedUrl: async () => ({ data: { signedUrl: 'https://signed.example/x' }, error: null }),
        }),
      },
    },
  };
});

vi.mock('../../offline/storage', async (orig) => {
  const real = await orig<typeof import('../../offline/storage')>();
  return {
    ...real,
    getOfflineItem: async (...args: Parameters<typeof real.getOfflineItem>) => {
      // The copy as read now, answered when released.
      const gate = db.offlineGate;
      db.offlineGate = null;
      const value = await real.getOfflineItem(...args);
      if (gate) await gate;
      return value;
    },
    setOfflineItem: async (...args: Parameters<typeof real.setOfflineItem>) => {
      if (db.failWrite) throw new Error('QuotaExceededError');
      return real.setOfflineItem(...args);
    },
  };
});

import { bandFileProblem, bandFileType, bandFileUrl, deleteBandFile, listBandFiles, renameBandFile, uploadBandFile, withDeviceChanges } from '../bandFiles';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? ''));

beforeEach(() => {
  Object.assign(db, {
    insertError: null, insertResult: null, inserted: null, listError: null, listResult: null, removed: [], uploaded: [], steps: [], removeErrors: [], removeThrows: false, refuse: false, stored: true,
    refLookup: { data: [], error: null }, objects: [], listCalls: 0, listGate: null, updateResult: null, offlineGate: null, insertGate: null, updateGates: [], updateResults: [], failWrite: false,
    rowDelete: { data: [{ id: 'f1' }], error: null },
  });
  localStorage.clear();
});

describe('band files service (D-20)', () => {
  it('types: PDFs, pictures, recordings, text and Word; not programs, spreadsheets or old Office', () => {
    expect(bandFileType({ name: 'load-in.PDF', type: '' })).toBe('application/pdf');
    expect(bandFileType({ name: 'stage-plot.png', type: 'image/png' })).toBe('image/png');
    expect(bandFileType({ name: 'setlist.docx', type: '' })).toContain('wordprocessingml');
    expect(bandFileType({ name: 'setup.exe', type: 'application/x-msdownload' })).toBeNull();
    // The bucket's list (hub, 12-15): pdf, images, audio, txt, docx; 25 MB.
    expect(bandFileType({ name: 'notes.txt', type: '' })).toBe('text/plain');
    expect(bandFileType({ name: 'fees.xlsx', type: '' })).toBeNull();
    expect(bandFileType({ name: 'old.doc', type: 'application/msword' })).toBeNull();
    expect(bandFileType({ name: 'list.csv', type: 'text/csv' })).toBeNull();
    expect(bandFileProblem({ name: 'big.wav', type: 'audio/wav', size: 26 * 1024 * 1024 }, t)).toBe('This file is over 25 MB.');
    expect(bandFileProblem({ name: 'ok.wav', type: 'audio/wav', size: 25 * 1024 * 1024 }, t)).toBeNull();
  });

  it('upload: the file goes in the band folder; a refused row takes it back out', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    expect((await uploadBandFile('b1', file, 'u1')).error).toBeNull();
    expect(db.uploaded[0]).toMatch(/^b1\/.+-Stage[-_ ]?plot\.pdf$/i);
    db.insertError = { message: 'new row violates row-level security policy', code: '42501' };
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r.file).toBeNull();
    expect(db.removed.length).toBe(1);
    expect(db.removed[0][0]).toBe(db.uploaded[1]);
  });

  it('offline: the last list seen by this person answers, marked cached', async () => {
    expect((await listBandFiles('b1', 'u1')).cached).toBe(false);
    await new Promise((r) => setTimeout(r, 20));
    db.listError = { message: 'Failed to fetch' };
    const r = await listBandFiles('b1', 'u1');
    expect(r.cached).toBe(true);
    expect(r.files.map((f) => f.name)).toEqual(['W-9.pdf']);
    // Another person on this phone gets nothing from it.
    expect((await listBandFiles('b1', 'u2')).files).toEqual([]);
  });

  it('only band-files refs get a signed link', async () => {
    expect(await bandFileUrl('sb://band-files/b1/f1-w-9.pdf')).toBe('https://signed.example/x');
    expect(await bandFileUrl('sb://song-files/b1/chart/x.pdf')).toBeNull();
  });

  // Codex review 12-17 H6: a delete that left the stored file behind
  // reported success and took the row (the only way to retry) with it.
  it('delete: the stored file goes first, then the row', async () => {
    expect(await deleteBandFile({ id: 'f1', ref: 'sb://band-files/b1/f1-w-9.pdf' })).toEqual({ error: null });
    expect(db.removed).toEqual([['b1/f1-w-9.pdf']]);
    expect(db.steps).toEqual(['object', 'row']);
  });

  it('delete: storage refusing keeps the row and reports the failure', async () => {
    db.removeErrors = [{ message: 'Storage is down' }];
    const r = await deleteBandFile({ id: 'f1', ref: 'sb://band-files/b1/f1-w-9.pdf' });
    expect(r.error).toBe('Storage is down');
    expect(db.steps).toEqual(['object']);
  });

  it('delete: a network failure on storage keeps the row and reports it', async () => {
    db.removeThrows = true;
    const r = await deleteBandFile({ id: 'f1', ref: 'sb://band-files/b1/f1-w-9.pdf' });
    expect(r.error).toBeTruthy();
    expect(db.steps).toEqual(['object']);
  });

  it('delete: a row RLS filtered out is still an error', async () => {
    db.rowDelete = { data: [], error: null };
    expect((await deleteBandFile({ id: 'f1', ref: 'sb://band-files/b1/f1-w-9.pdf' })).error).toBe('not allowed');
  });

  it('upload rollback: a failed removal is tried again', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'new row violates row-level security policy', code: '42501' };
    db.removeErrors = [{ message: 'Storage is down' }];
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r.file).toBeNull();
    expect(r.error).toBeTruthy();
    expect(db.removed.length).toBe(2);
    expect(db.removed[1][0]).toBe(db.uploaded[0]);
  });

  // Codex re-review 12-17 (#700): an empty deletion list is not a deletion.
  it('delete: Storage refusing silently (nothing deleted, file still there) keeps the row', async () => {
    db.refuse = true;
    const r = await deleteBandFile({ id: 'f1', ref: 'sb://band-files/b1/f1-w-9.pdf' });
    expect(r.error).toBeTruthy();
    expect(db.steps).toEqual(['object']);
  });

  it('delete: nothing deleted because the file is already gone finishes the delete', async () => {
    db.refuse = true;
    db.stored = false;
    expect(await deleteBandFile({ id: 'f1', ref: 'sb://band-files/b1/f1-w-9.pdf' })).toEqual({ error: null });
    expect(db.steps).toEqual(['object', 'row']);
  });

  it('upload rollback: a silent refusal is tried again', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'new row violates row-level security policy', code: '42501' };
    db.refuse = true;
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed.length).toBe(2);
  });

  // Codex re-review 3 (12-17, H6, 8, 9): nothing kept on the device; the
  // file list never waits for or does cleanup. What two failed removals
  // leave stays in Storage, admin-only (264), shown nowhere.
  it('upload rollback: failed twice, nothing is kept on the device and the list does not clean up', async () => {
    const file = new File(['%PDF'], 'Alex Hart W-9.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'new row violates row-level security policy', code: '42501' };
    db.removeErrors = [{ message: 'Storage is down' }, { message: 'Storage is down' }];
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed.length).toBe(2);
    expect(localStorage.length).toBe(0);
    db.removed = [];
    await listBandFiles('b1', 'u1');
    expect(db.removed).toEqual([]);
    expect(db.listCalls).toBe(0);
  });

  // Re-review 3 (12-17): the row did save, only its answer was lost: the
  // upload worked, and says so (a retry would add it twice).
  it('upload rollback: a row that did save (its answer was lost) is the upload, kept and reported as added', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'Failed to fetch' };
    const saved = { id: 'saved', band_id: 'b1', name: 'Stage plot.pdf', ref: '', created_at: '2026-12-17T10:00:00Z' };
    db.refLookup = { data: [saved], error: null };
    // The lookup finds the row this upload inserted (its own ref).
    Object.defineProperty(saved, 'ref', { get: () => db.inserted?.ref, enumerable: true });
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r).toEqual({ file: saved, error: null });
    expect(db.removed).toEqual([]);
  });

  it('upload rollback: the row lookup failing removes nothing', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'Failed to fetch' };
    db.refLookup = { data: null, error: { message: 'Failed to fetch' } };
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed).toEqual([]);
  });

  // Codex re-review 5 (12-17, H6): a lost connection on the insert may
  // still commit after the lookup: never remove on that alone.
  it('upload rollback: the insert\'s connection lost and no row yet: the file is left, never removed', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'TypeError: Failed to fetch' };
    db.refLookup = { data: [], error: null };
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r.file).toBeNull();
    expect(r.error).toBeTruthy();
    // Re-review 6: not known, so not "wasn't added".
    expect(r.unconfirmed).toBe(true);
    expect(db.removed).toEqual([]);
  });

  it('upload: a server refusal is a plain failure, not unconfirmed', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'new row violates row-level security policy', code: '42501' };
    expect((await uploadBandFile('b1', file, 'u1')).unconfirmed).toBeFalsy();
  });

  // Codex re-review 8 (12-17): an empty-body error is still an error, and
  // the cached list answers (never cached over).
  it('list: a 502 with an empty body is an error with a message, and the cached list answers', async () => {
    expect((await listBandFiles('b1', 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    db.listResult = { data: null, error: { message: '' } };
    const r = await listBandFiles('b1', 'u1');
    expect(r.error).toBeTruthy();
    expect(r.cached).toBe(true);
    expect(r.files.map((f) => f.name)).toEqual(['W-9.pdf']);
  });

  it('list: a 404 with an empty body (no data, no error) is an error too, and keeps the cache', async () => {
    expect((await listBandFiles('b1', 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    db.listResult = { data: null, error: null };
    const r = await listBandFiles('b1', 'u1');
    expect(r.error).toBeTruthy();
    expect(r.files.map((f) => f.name)).toEqual(['W-9.pdf']);
    await new Promise((r) => setTimeout(r, 20));
    db.listResult = { data: null, error: { message: '' } };
    expect((await listBandFiles('b1', 'u1')).files.map((f) => f.name)).toEqual(['W-9.pdf']);
  });

  // Codex re-review 9 (12-17): a 404 whose body is [] reaches the client
  // as 200, [] and no count: not "the band has no files".
  it('list: an empty list with no count (a 404 with [] in it) is an error and keeps the cache', async () => {
    expect((await listBandFiles('b1', 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    db.listResult = { data: [], error: null, count: null };
    const r = await listBandFiles('b1', 'u1');
    expect(r.error).toBeTruthy();
    expect(r.files.map((f) => f.name)).toEqual(['W-9.pdf']);
  });

  it('list: an empty list the server counted (0) is a band with no files', async () => {
    db.listResult = { data: [], error: null, count: 0 };
    expect(await listBandFiles('b1', 'u1')).toEqual({ files: [], cached: false, error: null });
  });

  // Codex re-review 10 (12-17): a 404 with [] in it reaches the insert as
  // 200 and []: no row came back, so it is not "added".
  it('upload: an insert answering [] (a 404 with [] in it) is unconfirmed, not added, and removes nothing', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertResult = { data: [], error: null, status: 200 };
    db.refLookup = { data: [], error: null };
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r.file).toBeNull();
    expect(r.unconfirmed).toBe(true);
    expect(db.removed).toEqual([]);
  });

  it('upload: a returned row for another file is not this upload', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertResult = { data: { id: 'other', ref: 'sb://band-files/b1/other.pdf' }, error: null, status: 201 };
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r.file).toBeNull();
    expect(r.unconfirmed).toBe(true);
  });

  // Codex re-review 12 (12-17): the row lookup after a lost answer counts
  // only this file's row, the same as the insert's answer.
  it('upload: a lookup answering another file\'s row is not this upload', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'Failed to fetch' };
    db.refLookup = { data: [{ id: 'other', ref: 'sb://band-files/b1/other.pdf' }], error: null };
    const r = await uploadBandFile('b1', file, 'u1');
    expect(r.file).toBeNull();
    expect(r.unconfirmed).toBe(true);
    expect(db.removed).toEqual([]);
  });

  // Codex re-review 13/14 (12-17): a list read that a newer one (from any
  // screen) has passed leaves the device's copy alone and says it is stale.
  it('list: a superseded read does not overwrite the copy on this device', async () => {
    let release!: () => void;
    const rows = db.rows;
    db.rows = [];
    db.listGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b1', 'u9');
    db.rows = rows;
    expect((await listBandFiles('b1', 'u9')).stale).toBeUndefined();
    release();
    expect((await older).stale).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    db.listError = { message: 'Failed to fetch' };
    expect((await listBandFiles('b1', 'u9')).files.map((f) => f.name)).toEqual(['W-9.pdf']);
  });

  it('list: a read made before an upload was added is stale', async () => {
    let release!: () => void;
    db.listGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b1', 'u1');
    await uploadBandFile('b1', new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' }), 'u1');
    release();
    expect((await older).stale).toBe(true);
  });

  // Codex re-review 18 (12-17): a read asked before a file was deleted is
  // stale too (it may still list the file).
  it('list: a read made before a delete is stale', async () => {
    let release!: () => void;
    db.listGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b1', 'u1');
    expect((await deleteBandFile({ id: 'f1', band_id: 'b1', ref: 'sb://band-files/b1/f1-w-9.pdf' }, 'u1')).error).toBeNull();
    release();
    expect((await older).stale).toBe(true);
  });

  it('list: a read made before a rename is stale', async () => {
    let release!: () => void;
    db.listGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b1', 'u1');
    expect((await renameBandFile('f1', 'W-9 (2026).pdf', { bandId: 'b1', userId: 'u1' })).error).toBeNull();
    release();
    expect((await older).stale).toBe(true);
  });

  // Codex re-review 20 (12-17): an empty-body 502 has message '': still a
  // failure, never read as success.
  it('rename and delete: an error with no words is still an error', async () => {
    db.updateResult = { data: null, error: { message: '' } };
    expect((await renameBandFile('f1', 'W-9 (2026).pdf', { bandId: 'b1', userId: 'u1' })).error).toBeTruthy();
    db.rowDelete = { data: null, error: { message: '' } };
    expect((await deleteBandFile({ id: 'f1', band_id: 'b1', ref: 'sb://band-files/b1/f1-w-9.pdf' }, 'u1')).error).toBeTruthy();
  });

  // Codex re-review 21 (12-17): a stale answer carries the adds, renames and
  // deletes made while it was asked, from any screen (one closed meanwhile).
  it('list: a stale answer carries the changes made while it was asked', async () => {
    let release!: () => void;
    db.listGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b1', 'u1');
    const up = await uploadBandFile('b1', new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' }), 'u1');
    expect((await renameBandFile('f1', 'W-9 (2026).pdf', { bandId: 'b1', userId: 'u1' })).error).toBeNull();
    release();
    const r = await older;
    expect(r.stale).toBe(true);
    expect(r.files.map((f) => f.name)).toEqual(['Stage plot.pdf', 'W-9 (2026).pdf']);
    expect(r.files[0].id).toBe(up.file!.id);
    db.listGate = new Promise<void>((res) => (release = res));
    const again = listBandFiles('b1', 'u1');
    expect((await deleteBandFile({ id: 'f1', band_id: 'b1', ref: 'sb://band-files/b1/f1-w-9.pdf' }, 'u1')).error).toBeNull();
    release();
    expect((await again).files.map((f) => f.id)).toEqual([]);
  });

  // Codex re-review 22 (12-17): this device's changes stay until a server
  // list asked after them answers: a failed retry's cached list and a change
  // landing while the cached list is read still carry them.
  it('list: a failed read after a stale one still carries the upload', async () => {
    let release!: () => void;
    db.listGate = new Promise<void>((r) => (release = r));
    const first = listBandFiles('b3', 'u1');
    await uploadBandFile('b3', new File(['%PDF'], 'A.pdf', { type: 'application/pdf' }), 'u1');
    release();
    expect((await first).stale).toBe(true);
    db.listError = { message: 'Failed to fetch' };
    expect((await listBandFiles('b3', 'u1')).files.map((f) => f.name)).toContain('A.pdf');
  });

  it('list: an upload landing while the cached list is read is carried and marks it stale', async () => {
    db.listError = { message: 'Failed to fetch' };
    let release!: () => void;
    db.offlineGate = new Promise<void>((r) => (release = r));
    const read = listBandFiles('b4', 'u1');
    await new Promise((r) => setTimeout(r, 0));
    await uploadBandFile('b4', new File(['%PDF'], 'B.pdf', { type: 'application/pdf' }), 'u1');
    release();
    const r = await read;
    expect(r.stale).toBe(true);
    expect(r.files.map((f) => f.name)).toContain('B.pdf');
  });

  // Codex re-review 23 (12-17).
  it('list: one account\'s changes never reach another account\'s list', async () => {
    await uploadBandFile('b5', new File(['%PDF'], 'W-9 private.pdf', { type: 'application/pdf' }), 'u1');
    db.listError = { message: 'Failed to fetch' };
    expect((await listBandFiles('b5', 'u2')).files).toEqual([]);
    expect((await listBandFiles('b5', null)).files).toEqual([]);
  });

  it('list: an upload confirmed late, after its file was deleted here, stays deleted', async () => {
    let release!: () => void;
    db.insertGate = new Promise<void>((r) => (release = r));
    const up = uploadBandFile('b6', new File(['%PDF'], 'Late.pdf', { type: 'application/pdf' }), 'u1');
    await new Promise((r) => setTimeout(r, 0));
    expect((await deleteBandFile({ id: 'new', band_id: 'b6', ref: 'sb://band-files/b6/x' }, 'u1')).error).toBeNull();
    release();
    expect((await up).file?.id).toBe('new');
    db.listError = { message: 'Failed to fetch' };
    expect((await listBandFiles('b6', 'u1')).files.map((f) => f.id)).not.toContain('new');
  });

  it('list: a fresh answer keeps the changes an older read still needs', async () => {
    let release!: () => void;
    db.listGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b7', 'u1');
    expect((await deleteBandFile({ id: 'f1', band_id: 'b7', ref: 'sb://band-files/b7/f1-w-9.pdf' }, 'u1')).error).toBeNull();
    const rows = db.rows;
    db.rows = [];
    expect((await listBandFiles('b7', 'u1')).stale).toBeUndefined();
    db.rows = rows;
    release();
    const r = await older;
    expect(r.stale).toBe(true);
    expect(r.files.map((f) => f.id)).not.toContain('f1');
  });

  // Codex re-review 24 (12-17).
  it('list: an older failed read still gets a delete made after it began', async () => {
    // The device's copy lists f1.
    expect((await listBandFiles('b8', 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    db.listError = { message: 'Failed to fetch' };
    let release!: () => void;
    db.offlineGate = new Promise<void>((r) => (release = r));
    const older = listBandFiles('b8', 'u1');
    await new Promise((r) => setTimeout(r, 0));
    expect((await deleteBandFile({ id: 'f1', band_id: 'b8', ref: 'sb://band-files/b8/f1-w-9.pdf' }, 'u1')).error).toBeNull();
    db.listError = null;
    const rows = db.rows;
    db.rows = [];
    expect((await listBandFiles('b8', 'u1')).stale).toBeUndefined();
    db.rows = rows;
    release();
    expect((await older).files.map((f) => f.id)).not.toContain('f1');
  });

  it('list: a late answer to an older rename never undoes a newer one', async () => {
    let releaseOld!: () => void;
    db.updateGates = [new Promise<void>((r) => (releaseOld = r)), null];
    const scope = { bandId: 'b9', userId: 'u1' };
    const first = renameBandFile('f1', 'A.pdf', scope);
    expect((await renameBandFile('f1', 'B.pdf', scope)).error).toBeNull();
    releaseOld();
    expect((await first).error).toBeNull();
    db.listError = { message: 'Failed to fetch' };
    expect(withDeviceChanges('b9', 'u1', [{ id: 'f1', name: 'x' } as never]).map((f) => f.name)).toEqual(['B.pdf']);
  });

  // Codex re-review 25 (12-17).
  it('list: a delete stays applied while the device\'s copy could not be rewritten', async () => {
    expect((await listBandFiles('b10', 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    expect((await deleteBandFile({ id: 'f1', band_id: 'b10', ref: 'sb://band-files/b10/f1-w-9.pdf' }, 'u1')).error).toBeNull();
    db.failWrite = true;
    const rows = db.rows;
    db.rows = [];
    expect((await listBandFiles('b10', 'u1')).files).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    db.rows = rows;
    db.listError = { message: 'Failed to fetch' };
    expect((await listBandFiles('b10', 'u1')).files.map((f) => f.id)).not.toContain('f1');
  });

  it('list: a newer rename that fails does not hide an older one that saved', async () => {
    let releaseOld!: () => void;
    db.updateGates = [new Promise<void>((r) => (releaseOld = r)), null];
    db.updateResults = [null, { data: null, error: { message: 'Failed to fetch' } }];
    const scope = { bandId: 'b11', userId: 'u1' };
    const first = renameBandFile('f1', 'A.pdf', scope);
    expect((await renameBandFile('f1', 'B.pdf', scope)).error).toBeTruthy();
    releaseOld();
    expect((await first).error).toBeNull();
    expect(withDeviceChanges('b11', 'u1', [{ id: 'f1', name: 'x' } as never]).map((f) => f.name)).toEqual(['A.pdf']);
  });
  // Block 8, case 253 (12-20 feedback): deleted "Stage plot.pdf", restarted the app with the
  // list read failing: the deleted file was back, from the copy kept on this device.
  it('253: a file deleted here stays deleted after a restart, when the list read fails and the device copy answers', async () => {
    db.rows = [
      { id: 'f1', band_id: 'b12', name: 'W-9.pdf', ref: 'sb://band-files/b12/f1-w-9.pdf', created_at: '2026-12-01T10:00:00Z' },
      { id: 'f2', band_id: 'b12', name: 'Stage plot.pdf', ref: 'sb://band-files/b12/f2-stage-plot.pdf', created_at: '2026-12-02T10:00:00Z' },
    ];
    expect((await listBandFiles('b12', 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    db.rowDelete = { data: [{ id: 'f2' }], error: null };
    expect((await deleteBandFile({ id: 'f2', band_id: 'b12', ref: 'sb://band-files/b12/f2-stage-plot.pdf' }, 'u1')).error).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    // The app restarts: nothing of this run is left in memory, only the device's copy.
    vi.resetModules();
    const fresh = await import('../bandFiles');
    db.listError = { message: 'Failed to fetch' };
    const r = await fresh.listBandFiles('b12', 'u1');
    expect(r.cached).toBe(true);
    expect(r.files.map((f) => f.name)).toEqual(['W-9.pdf']);
  });
});
