import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ space: null as string | null, rows: {} as Record<string, unknown>, error: null as Error | null, calls: [] as string[] }));
vi.mock('../../supabase', () => ({
  supabase: {
    rpc: async (fn: string, args: { p_create: boolean }) => { h.calls.push(`${fn}:${args.p_create}`); return { data: h.space, error: null }; },
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      const answer = { data: h.rows[table] ?? null, error: h.error };
      for (const f of ['select', 'is', 'maybeSingle']) q[f] = () => q;
      q.limit = () => q;
      q.eq = (c: string, v: string) => { h.calls.push(`${table}.${c}=${v}`); return q; };
      q.update = (v: object) => { h.calls.push(`${table}:${JSON.stringify(v)}`); return q; };
      q.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(answer).then(ok, no);
      return q;
    },
  },
}));
import { choseOwnPlace, getOwnThings } from '../ownThings';

beforeEach(() => Object.assign(h, { space: null, rows: {}, error: null, calls: [] }));

describe('is anything theirs, with no band', () => {
  it('songs in their own place, dates, the choice made elsewhere: each is said', async () => {
    h.space = 'p1';
    h.rows = { songs: [{ id: 's' }], events: [], profiles: { user_mode: 'member' } };
    expect((await getOwnThings('me')).data).toEqual({ songs: true, dates: false, solo: false });
    expect(h.calls).toContain('songs.band_id=p1');
    expect(h.calls).toContain('events.created_by=me');
    h.rows = { songs: [], events: [{ id: 'e' }], profiles: { user_mode: 'solo' } };
    expect((await getOwnThings('me')).data).toEqual({ songs: false, dates: true, solo: true });
  });
  it('looking never makes the place', async () => {
    expect((await getOwnThings('me')).data).toEqual({ songs: false, dates: false, solo: false });
    expect(h.calls).toContain('bw_my_space:false');
    expect(h.calls.some((c) => c.startsWith('songs'))).toBe(false);
  });
  it('a failed read is not "nothing"', async () => {
    h.error = new Error('Failed to fetch');
    expect(await getOwnThings('me')).toEqual({ data: null, error: h.error });
    await expect(choseOwnPlace('me')).rejects.toBe(h.error);
  });
  it('the choice is one word on the profile, and nothing else', async () => {
    await choseOwnPlace('me');
    expect(h.calls).toEqual(['profiles:{"user_mode":"solo"}', 'profiles.id=me']);
  });
});
