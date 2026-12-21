/**
 * Case 182 (Dec 20 feedback): a gig that couldn't be read is not "no gig".
 * getBalanceGig answered every failed read (the quote's gig id, the gig by
 * quote, the gig's private money columns) as a gig with no deposit, so the
 * deposit sheet offered "Mark deposit received" for a deposit already in.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Res = { data: unknown; error: unknown };
const h = vi.hoisted(() => ({
  answers: {} as Record<string, Res>,
  priv: { data: [] as unknown[], error: null as Error | null },
}));

// A chainable query whose await gives the answer set for its table.
const query = (table: string) => {
  const res = () => h.answers[table] ?? { data: null, error: null };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
  q.maybeSingle = async () => res();
  q.then = (ok: (r: Res) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(res()).then(ok, ko);
  return q;
};
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: (table: string) => query(table) } }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: vi.fn(async () => h.priv) }));

import { getBalanceGig } from '../quoteLinks';

const QUOTE = '00000000-0000-4000-8000-000000000182';
const denied = { message: 'permission denied for table quotes', code: '42501' };

beforeEach(() => {
  h.answers = {};
  h.priv = { data: [], error: null };
});

describe('getBalanceGig: a failed read is an error, not "no gig" (182)', () => {
  it('the quote can’t be read: error', async () => {
    h.answers.quotes = { data: null, error: denied };
    const res = await getBalanceGig(QUOTE);
    expect(res.data).toBeNull();
    expect(res.error).toBeTruthy();
  });

  it('the gig by quote can’t be read: error', async () => {
    h.answers.quotes = { data: { converted_to_event_id: null }, error: null };
    h.answers.events = { data: null, error: { message: 'Failed to fetch' } };
    const res = await getBalanceGig(QUOTE);
    expect(res.error).toBeTruthy();
  });

  it('the gig’s money can’t be read: error, never deposit_paid false', async () => {
    h.answers.events = { data: { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2026-12-31' }, error: null };
    h.priv = { data: [], error: new Error('Failed to fetch') };
    const res = await getBalanceGig(QUOTE, 'evt-1');
    expect(res.data).toBeNull();
    expect(res.error).toBeTruthy();
  });

  it('read fine: the gig with its deposit', async () => {
    h.answers.events = { data: { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2026-12-31' }, error: null };
    h.priv = { data: [{ event_id: 'evt-1', private: { fee: 3200, deposit_amount: 960, deposit_paid: true, payment_status: 'partial' } }], error: null };
    const res = await getBalanceGig(QUOTE, 'evt-1');
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ id: 'evt-1', deposit_amount: 960, deposit_paid: true });
  });
});
