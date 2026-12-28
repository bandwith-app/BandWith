/**
 * F1: an accepted quote is changed with the client's yes. What is asked, what is saved at once, and what the
 * server is told. Made-up client (New York).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ link: null as any, rows: {} as Record<string, any[]>, rpc: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: h.rpc,
    from: (table: string) => {
      const q: any = { select: () => q, eq: () => q, in: () => q, maybeSingle: async () => ({ data: h.link, error: null }), then: (ok: any) => Promise.resolve({ data: h.rows[table] ?? [], error: null }).then(ok) };
      return q;
    },
  },
}));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), updateQuote: h.update }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = await orig<typeof import('@/lib/services/pricing')>();
  return { ...real, getBandPricing: async () => ({ ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' }) };
});

import { askQuoteChange, changeRow, findFirstQuote, prepareQuoteChange, refusalOf } from '../quoteChange';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { pageChanges } from '@/quote/changes';
import { clockRange } from '@/lib/clock';

const base = {
  id: 'q1', bandId: 'b1', status: 'ACCEPTED', updatedAt: '2026-11-16T15:00:00Z', respondedAt: '2026-11-16T14:00:00Z', quoteNumber: 'Q-2026-0012',
  clientName: 'Nora Patel', clientEmail: 'nora@example.com', eventName: 'Winter Party', eventDate: '2027-01-16', eventTimeStart: '20:00', eventTimeEnd: '23:00',
  venueName: 'Old Mill', venueCity: 'Beacon, NY', musicianCount: 4, numberOfSets: 2, setDuration: 45, cancellationPolicy: 'moderate',
  baseFee: 3500, subtotal: 3500, total: 3500, vatRate: 0, vatExempt: true, currency: 'USD', depositRequired: true, depositPercentage: 30, musicians: [], customItems: [],
} as any;
const accepted = () => buildClientQuoteSnapshot(base, 'en', { currency: 'USD', country: 'US' } as never);
const t = (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));

beforeEach(() => {
  h.link = { token: 'tok', lang: 'en', status: 'accepted', revoked_at: null, accepted_snapshot: accepted(), change: null };
  h.rows = {};
  h.rpc.mockReset().mockResolvedValue({ data: { token: 'tok', version: 2, done: false }, error: null });
  h.update.mockReset().mockResolvedValue({ data: { id: 'q1', band_id: 'b1', updated_at: '2026-11-17T10:00:00Z' }, error: null });
});

describe('F1: changing an accepted quote', () => {
  it('one hour and $500 more: the client is asked, with what it was and what it would be', async () => {
    const c = (await prepareQuoteChange(base, { eventTimeEnd: '23:59', baseFee: 4000 }, 'b1'))!;
    expect(c.changes.map((x) => changeRow(x, t, 'USD')).map((r) => [r.key, r.was, r.now])).toEqual([
      ['hours', clockRange('20:00', '23:00'), clockRange('20:00', '23:59')],
      ['included', null, null],
      ['price', '$3,500', '$4,000'],
      ['deposit', '$1,050', '$1,200'],
    ]);
    expect(c.patch).toEqual(expect.objectContaining({ base_fee: 4000 }));
    expect(Object.keys(c.patch).some((k) => ['total', 'subtotal', 'deposit_amount', 'edit_base_at', 'status', 'client_name'].includes(k))).toBe(false);
    expect(h.update).not.toHaveBeenCalled();
  });

  it('asked: the quote itself is not touched; the server gets the change, the page and when it was read', async () => {
    const c = (await prepareQuoteChange(base, { baseFee: 4000 }, 'b1'))!;
    expect(await askQuoteChange(c)).toMatchObject({ ok: true, version: 2 });
    expect(h.update).not.toHaveBeenCalled();
    expect(h.rpc).toHaveBeenCalledWith('bw_quote_change_ask', expect.objectContaining({ p_quote_id: 'q1', p_said: false, p_read_at: base.updatedAt, p_snapshot: expect.objectContaining({ total: 4000 }) }));
  });

  it('how to reach the client is put right at once, and only it', async () => {
    const c = (await prepareQuoteChange(base, { clientPhone: '(201) 555-0123', baseFee: 4000 }, 'b1'))!;
    await askQuoteChange(c, true);
    expect(Object.keys(h.update.mock.calls[0][1]).sort()).toEqual(['client_phone', 'edit_base_at']);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_said: true, p_read_at: '2026-11-17T10:00:00Z' });
  });

  it.each([
    ['the band’s own notes', { internalNotes: 'Bring the small PA' }],
    ['a corrected email', { clientEmail: 'nora.patel@example.com' }],
  ])('%s: nothing to ask', async (_n, typed) => {
    expect(await prepareQuoteChange(base, typed, 'b1')).toBeNull();
  });

  it('accepted by phone, with no page: compared with the quote as it was', async () => {
    h.link = null;
    const c = (await prepareQuoteChange(base, { baseFee: 4000 }, 'b1'))!;
    expect(c.current.total).toBe(3500);
    expect(c.linkOff).toBe(false);
  });

  it('why it could not go in', () => {
    expect(refusalOf({ code: 'BWQ36' })).toBe('moved');
    expect(refusalOf({ code: 'BWQ35' })).toBe('paid_in_full');
    expect(refusalOf({ code: 'BWQ37' })).toBe('below_received');
    expect(refusalOf(new Error('x'))).toBe('failed');
  });
});

describe('the price asked about is the one the server will save', () => {
  it('the form’s own total is never trusted: the subtotal moves by its parts', async () => {
    // An older quote whose parts never added up to its subtotal.
    const old = { ...base, baseFee: 3000 };
    const c = (await prepareQuoteChange(old, { baseFee: 3500, soundFee: 250, subtotal: 9999, total: 9999 }, 'b1'))!;
    expect(c.snapshot).toMatchObject({ subtotal: 4250, total: 4250 });
  });
  it('discount and tax follow', async () => {
    const c = (await prepareQuoteChange({ ...base, vatExempt: false, vatRate: 10 }, { baseFee: 4000, discountType: 'percentage', discountValue: 10 }, 'b1'))!;
    expect(c.snapshot).toMatchObject({ subtotal: 4000, discount: 400, net: 3600, vat: 360, total: 3960 });
  });
});

describe('the lines of a change', () => {
  it('a new day of an event named by its day is one line, not two', () => {
    expect(pageChanges({ title: 'Sat, Jan 16', date: '2027-01-16', total: 1 }, { title: 'Sun, Jan 17', date: '2027-01-17', total: 1 }).map((c) => c.fact)).toEqual(['day']);
  });
  it('the same page: none', () => expect(pageChanges(accepted(), accepted())).toEqual([]));
});

describe('a copy accepted while its first is still on', () => {
  const row = (id: string, more = {}) => ({ id, quote_number: `Q-${id}`, client_name: 'Nora Patel', client_email: 'nora@example.com', total: '3500', currency: 'USD', created_at: `2026-11-0${id}T10:00:00Z`, converted_to_event_id: `e${id}`, event_id: null, ...more });
  const copy = { ...base, id: '2' };
  it('the first one is found, by client and day', async () => {
    h.rows = { quotes: [row('1'), row('2')], events: [{ id: 'e1', status: 'confirmed' }] };
    expect(await findFirstQuote(copy, 'b1')).toEqual({ id: '1', number: 'Q-1', total: 3500, currency: 'USD' });
    // Asked on the later one, once.
    expect(await findFirstQuote({ ...base, id: '1' }, 'b1')).toBeNull();
  });
  it.each([
    ['its gig was canceled', { events: [{ id: 'e1', status: 'cancelled' }], quotes: [row('1'), row('2')] }],
    ['another client', { events: [{ id: 'e1', status: 'confirmed' }], quotes: [row('1', { client_email: 'leo@example.com', client_name: 'Leo M.' }), row('2')] }],
    ['the same gig', { events: [{ id: 'e1', status: 'confirmed' }], quotes: [row('1'), row('2', { converted_to_event_id: 'e1' })] }],
  ])('%s: nothing to ask', async (_n, rows) => {
    h.rows = rows;
    expect(await findFirstQuote(copy, 'b1')).toBeNull();
  });
});
