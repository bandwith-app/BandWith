import { describe, it, expect, vi, beforeEach } from 'vitest';

/** 357: which date a moved night took the place of, from a server that may not have the column yet. */
const asked: string[] = [];
const server = { has357: true, down: false };
const row = { id: 'n1', band_id: 'b1', title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: '2026-12-31', parent_event_id: 's1' };
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async () => ({ data: [], error: null }),
    from: () => {
      let columns = '';
      let one = false;
      const q: any = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') {
            return (res: (v: unknown) => void) => {
              const named = columns.includes('moved_from');
              if (server.down) return res({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
              if (named && !server.has357) return res({ data: null, error: { code: '42703', message: 'column events.moved_from does not exist' } });
              const answer = named ? { ...row, moved_from: '2026-12-29' } : row;
              return res({ data: one ? answer : /\buser_id\b/.test(columns) ? [] : [answer], error: null });
            };
          }
          return (...args: unknown[]) => {
            if (prop === 'select') { columns = String(args[0]); if (columns.includes('parent_event_id')) asked.push(columns.includes('moved_from') ? 'with' : 'without'); }
            if (prop === 'single' || prop === 'maybeSingle') one = true;
            return q;
          };
        },
      });
      return q;
    },
  },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

beforeEach(() => {
  asked.length = 0;
  server.has357 = true;
  server.down = false;
  vi.resetModules();
});

describe('events.moved_from (357)', () => {
  it('comes with the events, and with one opened alone', async () => {
    const { getEvents, getEvent } = await import('../events');
    expect((await getEvents('b1', { userId: 'me' })).data![0]).toMatchObject({ id: 'n1', moved_from: '2026-12-29' });
    expect((await getEvent('n1')).data).toMatchObject({ id: 'n1', moved_from: '2026-12-29' });
  });

  it('a server without 357: the events are read all the same, and it isn\'t asked again', async () => {
    server.has357 = false;
    const { getEvents, getEvent } = await import('../events');
    const { data, error } = await getEvents('b1', { userId: 'me' });
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data![0].moved_from).toBeUndefined();
    expect((await getEvent('n1')).data).toMatchObject({ id: 'n1' });
    expect(asked).toEqual(['with', 'without', 'without']);
  });

  it('any other failure is a failure, and the column is still asked for next time', async () => {
    server.down = true;
    const { getEvents } = await import('../events');
    expect((await getEvents('b1', { userId: 'me' })).error).toBeTruthy();
    server.down = false;
    expect((await getEvents('b1', { userId: 'me' })).data![0].moved_from).toBe('2026-12-29');
    expect(asked).not.toContain('without');
  });
});
