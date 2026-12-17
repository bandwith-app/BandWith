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
  rows: [{ id: 'f1', band_id: 'b1', name: 'W-9.pdf', ref: 'sb://band-files/b1/f1-w-9.pdf', created_at: '2026-12-01T10:00:00Z' }],
}));
vi.mock('../../supabase', () => {
  const chain = (table: string) => {
    const c: any = {
      select: () => c,
      eq: () => c,
      order: () => Promise.resolve(db.listError ? { data: null, error: db.listError } : { data: db.rows, error: null }),
      insert: () => c,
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
          remove: async (paths: string[]) => (db.removed.push(paths), { error: null }),
          createSignedUrl: async () => ({ data: { signedUrl: 'https://signed.example/x' }, error: null }),
        }),
      },
    },
  };
});

import { bandFileProblem, bandFileType, bandFileUrl, listBandFiles, uploadBandFile } from '../bandFiles';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? ''));

beforeEach(() => {
  Object.assign(db, { insertError: null, listError: null, removed: [], uploaded: [] });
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
});
