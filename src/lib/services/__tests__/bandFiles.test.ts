/**
 * Audit 12-15 D-20: the band's files service. A row that fails takes its
 * stored file back out; offline the last list seen on this phone answers;
 * only the band's own sb://band-files refs open.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  insertError: null as null | { message: string },
  listError: null as null | { message: string },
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
  rows: [{ id: 'f1', band_id: 'b1', name: 'W-9.pdf', ref: 'sb://band-files/b1/f1-w-9.pdf', created_at: '2026-12-01T10:00:00Z' }],
}));
vi.mock('../../supabase', () => {
  const chain = (table: string) => {
    const c: any = {
      select: () => c,
      eq: () => c,
      limit: () => Promise.resolve(db.refLookup),
      order: () => Promise.resolve(db.listError ? { data: null, error: db.listError } : { data: db.rows, error: null }),
      insert: () => c,
      delete: () => {
        db.steps.push('row');
        const d: any = { eq: () => d, select: () => Promise.resolve(db.rowDelete) };
        return d;
      },
      single: () =>
        Promise.resolve(db.insertError ? { data: null, error: db.insertError } : { data: { id: 'new', band_id: 'b1', name: 'Stage plot.pdf', ref: 'sb://band-files/b1/x' }, error: null }),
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

import { bandFileProblem, bandFileType, bandFileUrl, deleteBandFile, listBandFiles, sweepBandFileOrphans, uploadBandFile } from '../bandFiles';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? ''));

beforeEach(() => {
  Object.assign(db, {
    insertError: null, listError: null, removed: [], uploaded: [], steps: [], removeErrors: [], removeThrows: false, refuse: false, stored: true,
    refLookup: { data: [], error: null }, objects: [], listCalls: 0,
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
    db.insertError = { message: 'new row violates row-level security policy' };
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
    db.insertError = { message: 'new row violates row-level security policy' };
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
    db.insertError = { message: 'new row violates row-level security policy' };
    db.refuse = true;
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed.length).toBe(2);
  });

  // Codex re-review 3 (12-17, H6, 8, 9): nothing kept on the device; the
  // file list never waits for cleanup; an admin's sweep finds what's left.
  it('upload rollback: failed twice, nothing is kept on the device and the list does not wait for cleanup', async () => {
    const file = new File(['%PDF'], 'Alex Hart W-9.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'Failed to fetch' };
    db.removeErrors = [{ message: 'Storage is down' }, { message: 'Storage is down' }];
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed.length).toBe(2);
    expect(localStorage.length).toBe(0);
    db.removed = [];
    await listBandFiles('b1', 'u1');
    expect(db.removed).toEqual([]);
    expect(db.listCalls).toBe(0);
  });

  it('admin sweep: an hour-old file no row names goes; the band\'s files, fresh uploads and folders stay', async () => {
    const old = '2026-12-01T09:00:00Z';
    db.objects = [
      { id: 'o1', name: 'f1-w-9.pdf', created_at: old }, // the row's file
      { id: 'o2', name: 'lost-alex-hart-w-9.pdf', created_at: old }, // a rollback that failed
      { id: 'o3', name: 'uploading-now.pdf', created_at: new Date().toISOString() }, // its row may be on its way
      { id: null, name: 'some-folder', created_at: null },
    ];
    expect(await sweepBandFileOrphans('b1')).toEqual({ removed: 1, error: null });
    expect(db.removed).toEqual([['b1/lost-alex-hart-w-9.pdf']]);
  });

  it('admin sweep: the rows not read removes nothing', async () => {
    db.objects = [{ id: 'o2', name: 'lost.pdf', created_at: '2026-12-01T09:00:00Z' }];
    db.listError = { message: 'Failed to fetch' };
    expect((await sweepBandFileOrphans('b1')).error).toBeTruthy();
    expect(db.removed).toEqual([]);
  });

  it('admin sweep: a row that turns up by ref keeps the file', async () => {
    db.objects = [{ id: 'o2', name: 'late-row.pdf', created_at: '2026-12-01T09:00:00Z' }];
    db.refLookup = { data: [{ id: 'late' }], error: null };
    expect(await sweepBandFileOrphans('b1')).toEqual({ removed: 0, error: null });
    expect(db.removed).toEqual([]);
  });

  it('upload rollback: a row that did save (its answer was lost) keeps the file', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'Failed to fetch' };
    db.refLookup = { data: [{ id: 'saved' }], error: null };
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed).toEqual([]);
  });

  it('upload rollback: the row lookup failing removes nothing (the sweep decides later)', async () => {
    const file = new File(['%PDF'], 'Stage plot.pdf', { type: 'application/pdf' });
    db.insertError = { message: 'Failed to fetch' };
    db.refLookup = { data: null, error: { message: 'Failed to fetch' } };
    expect((await uploadBandFile('b1', file, 'u1')).file).toBeNull();
    expect(db.removed).toEqual([]);
  });
});
