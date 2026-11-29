import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ calls: [] as { table: string; update: unknown; eq: [string, unknown][] }[], error: null as unknown }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const call = { table, update: undefined as unknown, eq: [] as [string, unknown][] };
    db.calls.push(call);
    const q: any = {
      update: (v: unknown) => {
        call.update = v;
        return q;
      },
      eq: (c: string, v: unknown) => {
        call.eq.push([c, v]);
        return q;
      },
      then: (res: (v: unknown) => void) => res({ error: db.error }),
    };
    return q;
  };
  return { supabase: { from } };
});

import { saveArrangement } from '../arrangements';

beforeEach(() => {
  db.calls = [];
  db.error = null;
});

describe('saving an arrangement (plan S3)', () => {
  const short = { v: 1 as const, order: [{ at: 1, label: 'Chorus' }] };
  it('tonight: on this gig\'s setlist row', async () => {
    expect(await saveArrangement({ scope: 'gig', rowId: 'row-1', songId: 'song-1', value: short })).toEqual({ error: null });
    expect(db.calls).toEqual([{ table: 'setlist_songs', update: { arrangement: short }, eq: [['id', 'row-1']] }]);
  });
  it('every time: on the song', async () => {
    await saveArrangement({ scope: 'song', rowId: 'row-1', songId: 'song-1', value: null });
    expect(db.calls).toEqual([{ table: 'songs', update: { arrangement: null }, eq: [['id', 'song-1']] }]);
  });
  it('no row or song to write: refused, nothing sent', async () => {
    expect((await saveArrangement({ scope: 'song', rowId: 'row-1', songId: undefined, value: null })).error).toBeTruthy();
    expect((await saveArrangement({ scope: 'gig', rowId: '', songId: 'song-1', value: null })).error).toBeTruthy();
    expect(db.calls).toHaveLength(0);
  });
  it('the error comes back', async () => {
    db.error = { message: 'permission denied' };
    expect((await saveArrangement({ scope: 'gig', rowId: 'row-1', songId: 'song-1', value: short })).error).toEqual({ message: 'permission denied' });
  });
});
