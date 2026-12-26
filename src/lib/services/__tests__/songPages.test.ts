import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  stored: new Set<string>(),
  stopAt: 0,
  uploads: 0,
  rpc: [] as [string, Record<string, unknown>][],
  answer: null as unknown,
  rpcError: null as unknown,
  rows: [] as Record<string, unknown>[],
  copyFails: false,
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({ select: () => ({ in: async () => ({ data: h.rows, error: null }) }) }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      h.rpc.push([fn, args]);
      if (fn === 'bw_song_pages_unused') return { data: [], error: null };
      return { data: h.answer, error: h.rpcError };
    },
    storage: {
      from: () => ({
        // Stopped halfway, a file may be there all the same: the answer was lost, not the file.
        upload: async (path: string) => {
          h.uploads++;
          h.stored.add(path);
          return { error: h.uploads === h.stopAt ? { message: 'Failed to fetch' } : null };
        },
        remove: async (paths: string[]) => {
          paths.forEach((p) => h.stored.delete(p));
          return { error: null };
        },
        copy: async (_: string, to: string) => {
          if (h.copyFails && h.stored.size) return { error: { message: 'x' } };
          h.stored.add(to);
          return { error: null };
        },
      }),
    },
  },
}));
vi.mock('@/lib/appFlags', () => ({ isFlagOn: () => true, useFlag: () => true }));
vi.mock('@/lib/planNudge', () => ({ notePlanUse: async () => undefined }));

import type { PagesDraft } from '@/lib/pages/draft';
import { copyPages, savePages, sendPageFiles } from '../songPages';

const photo = (n: number) => new File([`photo ${n}`], `page ${n}.jpg`, { type: 'image/jpeg' });
const chart = 'sb://song-files/b/one.pdf';
const draft = (): PagesDraft => ({
  chart,
  seen: null,
  files: [],
  starts: [{ s: 'verse|0', p: 'p2', y: 0.2 }, { s: 'chorus|0', p: 'gone', y: 0.2 }],
  adds: { '+x': photo(2), '+y': photo(3), '+z': photo(4) },
  pages: [
    { id: '1', n: 1, w: 1, h: 1 },
    { id: 'p2', file: '+x', n: 1, w: 1, h: 1 },
    { id: 'p3', file: '+y', n: 1, w: 1, h: 1 },
    { id: 'p4', file: '+z', n: 1, w: 1, h: 1 },
  ],
});

beforeEach(() => {
  h.stored.clear();
  Object.assign(h, { stopAt: 0, uploads: 0, rpc: [], answer: { status: 'saved', updated_at: 't1', unused: [] }, rpcError: null, rows: [], copyFails: false });
});

describe('the pages of a song go up', () => {
  it('stopped halfway: nothing is left behind, and it says what to do', async () => {
    h.stopAt = 2;
    await expect(sendPageFiles('b', 's', draft())).rejects.toThrow('The connection stopped at file 2 of 3. Nothing was changed, your pages are still here: save again when you’re back online.');
    expect(h.uploads).toBe(2);
    expect([...h.stored]).toEqual([]);
    expect(h.rpc).toEqual([]);
  });
  it('all up, but not written: they go again', async () => {
    h.rpcError = { message: 'no' };
    const sent = await sendPageFiles('b', 's', draft());
    expect(h.stored.size).toBe(3);
    await expect(savePages('u', { id: 's', band_id: 'b', chart_url: chart }, draft(), sent)).rejects.toThrow('The pages weren’t saved. They are still here: save again.');
    expect([...h.stored]).toEqual([]);
  });
  it('someone else changed them meanwhile: theirs stay, and mine take no room', async () => {
    h.answer = { status: 'conflict' };
    const r = await savePages('u', { id: 's', band_id: 'b', chart_url: chart }, draft(), await sendPageFiles('b', 's', draft()));
    expect(r.conflict).toBe(true);
    expect([...h.stored]).toEqual([]);
  });
  it('written: every page has its stored file, and a start on no page is left out', async () => {
    const r = await savePages('u', { id: 's', band_id: 'b', chart_url: chart }, draft(), await sendPageFiles('b', 's', draft()));
    expect(r.conflict).toBeFalsy();
    const args = h.rpc.find(([fn]) => fn === 'bw_save_song_pages')![1] as { p_files: { path: string }[]; p_pages: { file?: string }[]; p_starts: unknown[] };
    expect(args.p_files.map((f) => f.path).sort()).toEqual([...h.stored].sort());
    expect(args.p_pages.map((p) => p.file)).toEqual([undefined, ...args.p_files.map((f) => f.path)]);
    expect(args.p_starts).toEqual([{ s: 'verse|0', p: 'p2', y: 0.2 }]);
  });
});

describe('a song copied to another band', () => {
  const row = { song_id: 's', band_id: 'b', chart_ref: chart, files: [{ path: 'b/s/x.jpg', name: 'x' }, { path: 'b/s/y.jpg', name: 'y' }], pages: [{ id: 'p', file: 'b/s/x.jpg', n: 1, w: 1, h: 1 }, { id: 'q', file: 'b/s/y.jpg', n: 1, w: 1, h: 1 }], starts: [], updated_at: 't' };
  const to = { id: 's2', band_id: 'b2', chart_url: 'sb://song-files/b2/one.pdf' };
  it('has its own copies', async () => {
    h.rows = [row];
    expect(await copyPages({ id: 's', chart_url: chart }, to)).toBe(true);
    const files = h.rpc[0][1].p_files as { path: string }[];
    expect(files.every((f) => f.path.startsWith('b2/s2/') && h.stored.has(f.path))).toBe(true);
  });
  it('that can’t be made whole: none is left, and it is said to be tried again', async () => {
    h.rows = [row];
    h.copyFails = true;
    expect(await copyPages({ id: 's', chart_url: chart }, to)).toBe(false);
    expect([...h.stored]).toEqual([]);
  });
  it('already there: not made twice', async () => {
    h.rows = [row, { ...row, song_id: 's2' }];
    expect(await copyPages({ id: 's', chart_url: chart }, to)).toBe(true);
    expect(h.rpc).toEqual([]);
  });
});
