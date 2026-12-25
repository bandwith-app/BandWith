import { describe, it, expect, vi, beforeEach } from 'vitest';

// Partner 12-02: a bad .txt import made ~120 songs, and the only way back was
// deleting them one by one. deleteSongs removes many in a few requests (the
// import's Undo, and "Delete songs" in the Repertoire options).
const h = vi.hoisted(() => ({
  calls: [] as { op: string; ids: string[] }[],
  rows: new Map<string, { id: string; audio_url: string | null; chart_url: string | null }>(),
  refuse: false,
  removed: [] as (string | null | undefined)[],
  scores: [] as string[],
}));

vi.mock('@/lib/supabase', () => {
  const from = () => {
    let op = 'select';
    let ids: string[] = [];
    const b: Record<string, unknown> = {
      select: () => b,
      delete: () => ((op = 'delete'), b),
      in: (_c: string, v: string[]) => ((ids = v), b),
      then: (res: (v: unknown) => unknown) => {
        h.calls.push({ op, ids });
        if (op === 'select') return Promise.resolve({ data: ids.map((id) => h.rows.get(id)).filter(Boolean), error: null }).then(res);
        const gone = h.refuse ? [] : ids.filter((id) => h.rows.delete(id)).map((id) => ({ id }));
        return Promise.resolve({ data: gone, error: null }).then(res);
      },
    };
    return b;
  };
  return { supabase: { from, rpc: vi.fn() }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
vi.mock('../songFiles', () => ({ removeSongFiles: async (refs: (string | null | undefined)[]) => void h.removed.push(...refs) }));

vi.mock('../songScores', () => ({
  scoreFilesOf: async (songs: { id: string }[]) => new Map(songs.filter((s) => s.id === 's3' || s.id === 's4').map((s) => [s.id, `b/${s.id}/x.mxl`])),
  removeScoreFiles: async (paths: string[]) => void h.scores.push(...paths),
}));

import { deleteSongs } from '../songs';

beforeEach(() => {
  h.calls.length = 0;
  h.removed.length = 0;
  h.scores.length = 0;
  h.refuse = false;
  h.rows.clear();
  for (let i = 0; i < 250; i++) h.rows.set(`s${i}`, { id: `s${i}`, audio_url: i === 3 ? 'sb://song-files/b/audio/x.m4a' : null, chart_url: null });
});

describe('deleteSongs', () => {
  it('deletes many songs in chunks, with their files', async () => {
    const ids = [...h.rows.keys()];
    const res = await deleteSongs(ids);
    expect(res).toEqual({ deleted: 250, error: null });
    expect(h.calls.filter((c) => c.op === 'delete').map((c) => c.ids.length)).toEqual([100, 100, 50]);
    expect(h.removed).toContain('sb://song-files/b/audio/x.m4a');
    expect(h.rows.size).toBe(0);
    expect(h.scores).toEqual(['b/s3/x.mxl', 'b/s4/x.mxl']);
  });

  it('nothing deleted (not an admin): says so', async () => {
    h.refuse = true;
    const res = await deleteSongs(['s1', 's2']);
    expect(res.deleted).toBe(0);
    expect(h.scores).toEqual([]);
    expect(res.error?.message).toMatch(/admins/);
  });

  it('no ids: no request', async () => {
    expect(await deleteSongs([])).toEqual({ deleted: 0, error: null });
    expect(h.calls).toHaveLength(0);
  });
});
