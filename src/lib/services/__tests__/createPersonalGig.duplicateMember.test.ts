import { describe, it, expect, vi } from 'vitest';

// Review of #565: the offline queue's replay of a slow personal gig can add
// its earnings row before the online request does. The online member insert
// then meets 23505 and rolled the gig back (deleted it), although the queue
// had already counted it as synced.
const m = vi.hoisted(() => ({ memberError: null as null | { message: string; code?: string }, deletes: 0 }));
vi.mock('../../supabase', () => {
  const chain = (table: string) => {
    let isDelete = false;
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'single') return async () => ({ data: { id: 'g1' }, error: null });
        if (prop === 'delete') return () => { isDelete = true; return q; };
        if (prop === 'then') {
          if (isDelete) m.deletes++;
          const p = Promise.resolve(table === 'event_members' ? { data: null, error: m.memberError } : { data: null, error: null });
          return p.then.bind(p);
        }
        return () => q;
      },
    });
    return q;
  };
  return {
    supabase: { from: (t: string) => chain(t) },
    getSafeUser: async () => ({ data: { user: { id: 'u1' } } }),
  };
});

import { createPersonalGig } from '../events';

const input = { userId: 'u1', title: 'Solo', eventDate: '2026-12-20', fee: 200 } as any;

describe('createPersonalGig: an earnings row already there', () => {
  it('23505 on the member insert is saved, the gig is not deleted', async () => {
    m.memberError = { message: 'duplicate key value violates unique constraint', code: '23505' };
    m.deletes = 0;
    const r = await createPersonalGig(input);
    expect(r.error).toBeNull();
    expect(r.data).toBeTruthy();
    expect(m.deletes).toBe(0);
  });

  it('any other member error still rolls the gig back', async () => {
    m.memberError = { message: 'permission denied', code: '42501' };
    m.deletes = 0;
    const r = await createPersonalGig(input);
    expect(r.error).toBeTruthy();
    expect(m.deletes).toBe(1);
  });
});
