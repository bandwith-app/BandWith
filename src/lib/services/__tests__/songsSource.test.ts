/**
 * P5 (28 Nov): every new song says where it came from (songs.source, 199):
 * typed in ('manual'), a file ('import') or picked from the built-in list
 * ('catalog'), so bulk rows can be found later. Until 199 is applied the
 * save goes through without the column. The bulk "Load 700+ songs" is gone.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  inserts: [] as unknown[],
  upserts: [] as unknown[],
  missing: false,
}));

vi.mock('@/lib/supabase', () => {
  const from = () => {
    let row: unknown;
    const q: any = {
      insert: (r: unknown) => ((row = r), h.inserts.push(r), q),
      upsert: (r: unknown, opts: unknown) => ((row = r), h.inserts.push(r), h.upserts.push(opts), q),
      select: () => q,
      single: () => q,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
        const hasSource = (Array.isArray(row) ? row : [row]).some((r) => r && typeof r === 'object' && 'source' in r);
        const out =
          h.missing && hasSource
            ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'source' column of 'songs' in the schema cache" } }
            : { data: Array.isArray(row) ? row : { id: 'new', ...(row as object) }, error: null };
        return Promise.resolve(out).then(res, rej);
      },
    };
    return q;
  };
  return { supabase: { from }, getSafeUser: async () => ({ data: { user: { id: 'u1' } } }) };
});

import * as songs from '../songs';

beforeEach(() => {
  h.inserts.length = 0;
  h.upserts.length = 0;
  h.missing = false;
});

describe('songs.source', () => {
  it('createSong saves the source it is given', async () => {
    const { error } = await songs.createSong({ band_id: 'b1', title: 'Superstition', source: 'catalog' });
    expect(error).toBeNull();
    expect(h.inserts[0]).toMatchObject({ title: 'Superstition', source: 'catalog', added_by: 'u1' });
  });

  it('before 199 is applied: saved again without the column', async () => {
    h.missing = true;
    const { data, error } = await songs.createSong({ band_id: 'b1', title: 'Superstition', source: 'catalog' });
    expect(error).toBeNull();
    expect(data).toBeTruthy();
    expect(h.inserts).toHaveLength(2);
    expect(h.inserts[1]).not.toHaveProperty('source');
  });

  it('a file import is marked "import"', async () => {
    await songs.bulkCreateSongs('b1', [{ title: 'Valerie', status: 'ready', priority: 'medium' } as never]);
    expect((h.inserts[0] as Array<Record<string, unknown>>)[0]).toMatchObject({ title: 'Valerie', source: 'import', band_id: 'b1' });
  });

  it('an import sent again leaves the songs already in as they are (audit of #725, M3)', async () => {
    const row = { id: 'song-1', title: 'Valerie', status: 'ready', priority: 'medium' } as never;
    await songs.bulkCreateSongs('b1', [row]);
    expect(h.upserts).toEqual([]);
    await songs.bulkCreateSongs('b1', [row], true);
    expect(h.upserts).toEqual([{ onConflict: 'id', ignoreDuplicates: true }]);
    expect((h.inserts[1] as Array<Record<string, unknown>>)[0]).toMatchObject({ id: 'song-1', source: 'import', band_id: 'b1' });
  });

  it('the bulk catalogue load is gone', () => {
    expect((songs as Record<string, unknown>).seedRepertoireSongs).toBeUndefined();
  });
});
