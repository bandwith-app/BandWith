import { describe, it, expect, vi, beforeEach } from 'vitest';

const from = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: vi.fn(), from: (t: string) => from(t) },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { createEvent } from '../events';
import { setActiveCurrency } from '@/lib/currency';

/** Chainable query stub that records insert payloads. */
const inserts: unknown[] = [];
const query = (result: unknown) => {
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => void) => res(result);
      return (...args: unknown[]) => {
        if (prop === 'insert') inserts.push(args[0]);
        return q;
      };
    },
  });
  return q;
};

beforeEach(() => {
  from.mockReset();
  inserts.length = 0;
  setActiveCurrency(null, null, true);
  from.mockImplementation(() => query({ data: { id: 'e1' }, error: null }));
});

describe('createEvent payload', () => {
  it('keeps "Fee TBD" from the wizard', async () => {
    await createEvent({ band_id: 'b1', title: 'Wedding', event_type: 'wedding', payment_status: 'tbd' });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', event_type: 'wedding', payment_status: 'tbd' });
  });

  it('leaves payment_status to the column default when not set', async () => {
    await createEvent({ band_id: 'b1', title: 'Club night' });
    expect(inserts[0]).not.toHaveProperty('payment_status');
  });

  // Codex 11-22: the date on hold made with a USD quote was created in the
  // column's default (EUR) until the quote was edited: the currency its
  // caller passes was dropped here.
  it('sends the currency it is given (a USD quote’s date on hold is in USD)', async () => {
    await createEvent({ band_id: 'b1', title: 'Rooftop wedding', status: 'tentative', fee: 4200, currency: 'USD' });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', status: 'tentative', fee: 4200, currency: 'USD' });
  });

  // Hub 12-17: every event of a USD band was stored in the column's default
  // (EUR), so its fee notices read "250,00 €". A gig is in its band's currency.
  it('a gig with no currency named is in its band’s currency', async () => {
    setActiveCurrency('USD', 'b1', true);
    await createEvent({ band_id: 'b1', title: 'Club night', fee: 250 });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', currency: 'USD' });
    await createEvent({ band_id: 'b1', title: 'Rehearsal', event_type: 'rehearsal', currency: '' });
    expect(inserts[1]).toMatchObject({ currency: 'USD' });
    // A currency its caller names (a quote's) still wins.
    await createEvent({ band_id: 'b1', title: 'Rooftop wedding', currency: 'GBP' });
    expect(inserts[2]).toMatchObject({ currency: 'GBP' });
  });

  it('another band than the one on screen (a queued create): left to the server, which knows that band', async () => {
    setActiveCurrency('USD', 'b1', true);
    await createEvent({ band_id: 'b2', title: 'Club night' });
    expect(inserts[0]).not.toHaveProperty('currency');
    setActiveCurrency(null, null, true);
    await createEvent({ band_id: 'b1', title: 'Club night', currency: '' });
    expect(inserts[1]).not.toHaveProperty('currency');
  });

  // 258: "Only this date" without 195 (rehearsalSkip's fallback, the demo)
  // made a copy that didn't name its series, so it was a stray one-off.
  it('sends the series a one-date copy belongs to', async () => {
    await createEvent({ band_id: 'b1', title: 'Weekly rehearsal', event_type: 'rehearsal', parent_event_id: 'series-1' });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', parent_event_id: 'series-1' });
    await createEvent({ band_id: 'b1', title: 'Club night' });
    expect(inserts[1]).not.toHaveProperty('parent_event_id');
  });
});

// Final audit A2: the link was dropped here, so a sub without an account got no email about the rehearsal.
describe('createEvent: the gig a rehearsal is for', () => {
  const GIG = '33333333-3333-4333-8333-333333333333';
  const rehearsal = (gig?: string) => ({ band_id: 'b1', title: 'Run-through', event_type: 'rehearsal', for_event_id: gig }) as Parameters<typeof createEvent>[0];

  it('is in the row sent', async () => {
    await createEvent(rehearsal(GIG));
    expect(inserts[0]).toMatchObject({ for_event_id: GIG });
  });

  it('is left out when there is none, or it is a gig still waiting on this phone', async () => {
    await createEvent(rehearsal());
    await createEvent(rehearsal('offline_ev_1'));
    for (const row of inserts) expect(row).not.toHaveProperty('for_event_id');
  });

  it('a database without the column yet: saved without it, not refused', async () => {
    from.mockImplementationOnce(() => query({ data: null, error: { code: 'PGRST204', message: "Could not find the 'for_event_id' column of 'events' in the schema cache" } }));
    expect((await createEvent(rehearsal(GIG))).error).toBeNull();
    expect(inserts[1]).not.toHaveProperty('for_event_id');
  });
});

// Final audit H2: the same waiting gig sent by two tabs. The slower one deleted it from the server.
describe('createEvent: a lineup that is there already, or not saved', () => {
  const ID = '44444444-4444-4444-8444-444444444444';
  const calls: string[] = [];
  /** `answers`: what each write on the lineup gets, in order; `there`: who is on it when read. */
  const server = (answers: unknown[], there: unknown = { data: [], error: null }) => {
    calls.length = 0;
    from.mockImplementation((table: string) => {
      let op = 'select';
      const q: any = new Proxy({}, {
        get(_t, prop: string) {
          if (prop === 'then') {
            calls.push(`${table}.${op}`);
            const out = table === 'events' ? { data: { id: ID }, error: null } : op === 'select' ? there : { data: null, error: answers.shift() ?? null };
            return (res: (v: unknown) => void) => res(out);
          }
          return () => { if (['insert', 'upsert', 'delete'].includes(prop)) op = prop; return q; };
        },
      });
      return q;
    });
  };
  const create = (id?: string) => createEvent({ ...(id ? { id } : {}), band_id: 'b1', title: 'Loft' }, [{ user_id: 'leo', fee: 100 }]);
  const refused = { code: '42501', message: 'new row violates row-level security policy' };

  it('there already: who is missing is added, nothing deleted', async () => {
    server([{ code: '23505', message: 'duplicate key value violates unique constraint' }]);
    expect((await create(ID)).error).toBeNull();
    expect(calls).toEqual(['events.insert', 'event_members.insert', 'event_members.upsert']);
  });

  it('a duplicate that is not the event’s own is never told as one (the queue would take it for sent)', async () => {
    const dup = { code: '23505', message: 'duplicate key value violates unique constraint' };
    server([dup, dup]);
    expect((await create(ID)).error).not.toHaveProperty('code');
  });

  it('no answer: kept, its next send completes the lineup', async () => {
    server([{ message: 'TypeError: Failed to fetch' }]);
    expect((await create(ID)).error?.message).toMatch(/Failed to fetch/);
    expect(calls).not.toContain('events.delete');
  });

  it('refused, but someone saved its lineup meanwhile: kept', async () => {
    server([refused], { data: [{ user_id: 'mia' }], error: null });
    expect((await create(ID)).error).toMatchObject({ code: '42501' });
    expect(calls).not.toContain('events.delete');
  });

  it('refused, nobody on it: taken back, as before', async () => {
    server([refused]);
    expect((await create(ID)).error).toBeTruthy();
    expect(calls).toContain('events.delete');
    server([{ message: 'TypeError: Failed to fetch' }]);
    await create();
    expect(calls).toContain('events.delete');
  });
});
