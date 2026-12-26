/**
 * Case 180 (feedback 12-20): one total per currency. A €1,000 gig of a
 * dollar band was added into "Booked" as $1,000 and its profit row read
 * "Fee $1,000.00". The band's currency stays in the six numbers; every
 * other currency gets its own totals, and each gig, client and musician
 * line says the currency it is in.
 */
import { describe, expect, it } from 'vitest';
import { moneyFlow } from '@/lib/moneyFlow';
import { bandCurrencyRows, moneyOverview, parseOverviewRows } from '@/lib/moneyOverview';

const gig = (over: Record<string, unknown>) => ({
  title: 'Gig', status: 'confirmed', event_type: 'gig', venue: null, currency: 'USD', deposit_amount: null, deposit_paid: false,
  deposit_received_amount: null, deposit_paid_on: null, payment_status: 'pending', paid_on: null, quote_id: null, client_name: null, balance: null,
  ...over,
});
const rows = parseOverviewRows({
  gigs: [
    gig({ id: 'brooklyn', title: 'Brooklyn Bowl', event_date: '2026-10-02', fee: 8300, payment_status: 'paid', paid_on: '2026-10-03', client_name: 'Bowl Events' }),
    gig({ id: 'lyon', title: 'Festival Lyon', event_date: '2026-10-20', currency: 'EUR', fee: 2100, deposit_amount: 600, deposit_paid: true, deposit_paid_on: '2026-09-01', client_name: 'Festival Lyon' }),
    gig({ id: 'nocur', title: 'Old row', event_date: '2026-11-02', currency: null, fee: 500, client_name: 'Aurora Events' }),
  ],
  payouts: [
    { event_id: 'brooklyn', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: null, paid_on: null, paid_method: null },
    { event_id: 'lyon', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 250, paid_at: '2026-10-21T10:00:00Z', paid_on: '2026-10-21', paid_method: 'bank' },
  ],
  deputies: [],
  expenses: [{ id: 'x', event_id: 'lyon', date: '2026-10-20', title: 'Train', category: 'TRAVEL', amount: 90, distance: null, distance_unit: null, distance_rate: null }],
});
const o = moneyOverview(rows, { year: 2026, today: '2026-12-01', currency: 'USD' });

describe('one total per currency (180)', () => {
  it('Booked in the band’s currency never takes in a gig in euros', () => {
    // 8300 + the gig with no currency recorded (the band's): never + 2100.
    expect(o.totals.booked).toBe(8800);
    expect(o.totals.collected).toBe(8300);
    expect(o.totals.musicians).toBe(300);
    expect(o.totals.expenses).toBe(0);
  });

  it('the euros get their own totals', () => {
    expect(o.otherTotals).toEqual([
      { currency: 'EUR', booked: 2100, collected: 600, toCollect: 1500, musicians: 250, expenses: 90, kept: 0, net: 1760 },
    ]);
  });

  it('a gig line says its currency (Fee €2,100, not $2,100)', () => {
    expect(o.gigs.find((g) => g.id === 'lyon')).toMatchObject({ currency: 'EUR', fee: 2100 });
    expect(o.gigs.find((g) => g.id === 'brooklyn')?.currency).toBeNull();
  });

  it('a client who owes in euros owes euros', () => {
    expect(o.owing.find((c) => c.eventId === 'lyon')).toMatchObject({ currency: 'EUR', due: 1500 });
    expect(o.owing.find((c) => c.eventId === 'nocur')).toMatchObject({ currency: null, due: 500 });
  });

  it('a musician’s fees in euros stay apart from their dollar total', () => {
    expect(o.musicians.find((m) => m.userId === 'leo')).toMatchObject({ total: 300, paid: 0, due: 300, other: { EUR: 250 } });
  });

  it('money in and out is in the band’s currency only, the euros apart', () => {
    const flow = moneyFlow(rows, { year: 2026, currency: 'USD' });
    expect(flow.months['2026-09']).toBeUndefined();
    expect(flow.months['2026-10']).toMatchObject({ in: 8300, out: 0 });
    expect(flow.others).toEqual([{ currency: 'EUR', in: 600, out: 340, left: 260, sent: 0 }]);
    const usd = bandCurrencyRows(rows, 'USD');
    expect(usd.gigs.map((g) => g.id)).toEqual(['brooklyn', 'nocur']);
    expect(usd.payouts.map((p) => p.eventId)).toEqual(['brooklyn']);
    expect(usd.expenses).toEqual([]);
  });

  it('no band currency known: everything in one total, as before', () => {
    const all = moneyOverview(rows, { year: 2026, today: '2026-12-01' });
    expect(all.totals.booked).toBe(10900);
    expect(all.otherTotals).toEqual([]);
  });
});

/**
 * Block 7 review M6: "Clients who owe" was built from this year's gigs only,
 * so on January 1 every unpaid December balance vanished from the list.
 */
describe('M6: clients who owe, whatever the gig’s year', () => {
  it('in January, December’s unpaid balance is still owed; a paid one is not', () => {
    const jan = moneyOverview(rows, { year: 2027, today: '2027-01-02', currency: 'USD' });
    // Nothing is booked in 2027 yet: the tiles are empty…
    expect(jan.totals.booked).toBe(0);
    // …but the clients of 2026 who have not paid still owe.
    const owed = Object.fromEntries(jan.owing.map((c) => [c.eventId, c]));
    expect(owed.nocur).toMatchObject({ due: 500, currency: null, state: 'collect', late: false });
    expect(owed.lyon).toMatchObject({ due: 1500, currency: 'EUR' });
    expect(owed.brooklyn).toBeUndefined();
  });
});
