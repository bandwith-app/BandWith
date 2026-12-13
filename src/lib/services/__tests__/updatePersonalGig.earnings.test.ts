import { describe, it, expect, vi } from 'vitest';

// Codex review 12-13 A16: a personal gig's fee edit writes the event and
// then its earnings row; the second write's error was ignored, so the gig
// showed the new fee and the earnings the old one.
const m = vi.hoisted(() => ({ memberError: null as null | { message: string } }));
vi.mock('../../supabase', () => {
  const chain = (table: string) => {
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'single') return async () => ({ data: { id: 'g1', fee: 300 }, error: null });
        if (prop === 'then') {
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

import { updatePersonalGig } from '../events';

describe('updatePersonalGig: the earnings row follows the fee', () => {
  it('a failed earnings write is the save failing (so it is retried or queued)', async () => {
    m.memberError = { message: 'TypeError: Failed to fetch' };
    const r = await updatePersonalGig({ eventId: 'g1', userId: 'u1', fee: 300 } as any);
    expect(r.error).toBeTruthy();
    expect(r.data).toBeNull();
  });

  it('both writes fine: saved', async () => {
    m.memberError = null;
    const r = await updatePersonalGig({ eventId: 'g1', userId: 'u1', fee: 300 } as any);
    expect(r.error).toBeNull();
  });
});
