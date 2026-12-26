/**
 * The year's profit and "Money in and out" are the same money seen twice: what is left in the band's
 * hands, plus what is still to come in, less what still has to go out. With everything of the year
 * moved in the year they must be the same number, cancelled gigs included, in every currency.
 */
import { describe, expect, it } from 'vitest';
import { moneyOverview, parseOverviewRows, withReceipts } from '@/lib/moneyOverview';
import { moneyFlow } from '@/lib/moneyFlow';

const gig = (over: Record<string, unknown>) => ({
  title: 'Gig', event_date: '2026-10-10', status: 'completed', event_type: 'gig', venue: null, currency: 'USD', fee: 1000,
  deposit_amount: null, deposit_paid: false, deposit_received_amount: null, deposit_paid_on: null, payment_status: 'pending', paid_on: null,
  quote_id: null, client_name: null, balance: null, ...over,
});
const pay = (event_id: string, user_id: string, fee: number, paid_on: string | null) =>
  ({ event_id, user_id, name: user_id, status: 'confirmed', fee, paid_at: paid_on && `${paid_on}T15:00:00Z`, paid_on, paid_method: paid_on && 'cash' });
const cost = (id: string, event_id: string | null, amount: number, date: string) => ({ id, event_id, date, title: id, category: 'PARKING', amount });
const read = (raw: Record<string, unknown[]>) => withReceipts(parseOverviewRows({ gigs: [], payouts: [], deputies: [], expenses: [], ...raw }), []);
const both = (rows: ReturnType<typeof read>, year = 2026) => ({
  o: moneyOverview(rows, { year, today: '2026-12-26', currency: 'USD' }),
  f: moneyFlow(rows, { year, currency: 'USD' }),
});

describe('the year’s profit and "Money in and out" agree', () => {
  it('a canceled gig: 600 kept, 400 paid to a musician', () => {
    const rows = read({
      gigs: [gig({ id: 'off', status: 'cancelled', payment_status: 'paid', paid_on: '2026-05-04', paid_amount: 1000, kept_amount: 600 })],
      payouts: [pay('off', 'leo', 400, '2026-05-06')],
    });
    const { o, f } = both(rows);
    expect(f.left).toBe(200);
    expect(o.totals).toMatchObject({ booked: 0, collected: 0, musicians: 400, kept: 600, net: 200 });
  });

  it('it counts in the year it came in, not the gig’s; nothing kept, nothing said', () => {
    const rows = read({
      gigs: [
        gig({ id: 'off', status: 'cancelled', event_date: '2027-02-06', deposit_amount: 300, deposit_paid: true, deposit_paid_on: '2026-12-01' }),
        gig({ id: 'back', status: 'cancelled', payment_status: 'paid', paid_on: '2026-05-04', paid_amount: 1000, kept_amount: 0 }),
      ],
    });
    expect(both(rows, 2026).o.totals).toMatchObject({ kept: 300, net: 300 });
    expect(both(rows, 2027).o.totals).toMatchObject({ kept: 0, net: 0 });
  });

  it('mixed data, everything moved in the year: the same number in every currency', () => {
    const rows = read({
      gigs: [
        gig({ id: 'played', payment_status: 'paid', paid_on: '2026-10-12', deposit_amount: 300, deposit_paid: true, deposit_paid_on: '2026-08-01' }),
        gig({ id: 'later', payment_status: 'paid', fee: 700, paid_on: '2026-10-12', paid_amount: 700, paid_later_amount: 100, paid_later_on: '2026-11-02' }),
        gig({ id: 'off', status: 'cancelled', fee: 0, deposit_amount: 600, deposit_paid: true, deposit_received_amount: 650, deposit_paid_on: '2026-05-04' }),
        gig({ id: 'euro', currency: 'EUR', fee: 500, payment_status: 'paid', paid_on: '2026-07-04' }),
        gig({ id: 'euroOff', currency: 'EUR', status: 'cancelled', payment_status: 'paid', paid_on: '2026-07-04', paid_amount: 200.5, kept_amount: 120.25 }),
        gig({ id: 'poundOff', currency: 'GBP', status: 'cancelled', deposit_amount: 80, deposit_paid: true, deposit_paid_on: '2026-03-04' }),
        gig({ id: 'quote', status: 'cancelled', event_type: 'quote', deposit_amount: 900, deposit_paid: true, deposit_paid_on: '2026-07-02' }),
      ],
      payouts: [pay('played', 'leo', 250.1, '2026-10-13'), pay('off', 'leo', 120, '2026-05-06'), pay('euroOff', 'leo', 60, '2026-07-06'), pay('off', 'sam', 90, null)],
      expenses: [cost('van', 'played', 80.35, '2026-10-10'), cost('room', null, 45, '2026-02-01'), cost('parking', 'off', 12, '2026-05-04'), cost('toll', 'euroOff', 7.5, '2026-07-04')],
    });
    const { o, f } = both(rows);
    expect(o.totals.net).toBe(f.left);
    expect(o.otherTotals.map((x) => [x.currency, x.net])).toEqual(f.others.map((x) => [x.currency, x.left]));
    expect(f.others.map((x) => x.currency)).toEqual(['EUR', 'GBP']);
  });

  it('paid over the price: once an admin says so it is the band’s, on that gig and in the total; before, the price is what counts', () => {
    const gigs = (kept_amount: number | null) => [
      gig({ id: 'over', fee: 800, payment_status: 'paid', paid_on: '2026-10-12', paid_amount: 1000, kept_amount }),
      gig({ id: 'euro', currency: 'EUR', fee: 300, payment_status: 'paid', paid_on: '2026-10-12', paid_amount: 350.5, kept_amount: kept_amount && 350.5 }),
    ];
    const said = both(read({ gigs: gigs(1000), payouts: [pay('over', 'leo', 250, '2026-10-13')] }));
    expect(said.o.totals).toMatchObject({ booked: 800, collected: 1000, kept: 200, net: 750 });
    expect(said.o.gigs.find((g) => g.id === 'over')?.profit).toBe(750);
    expect(said.o.totals.net).toBe(said.f.left);
    expect([said.o.otherTotals[0].net, said.f.others[0].left]).toEqual([350.5, 350.5]);
    const asked = both(read({ gigs: gigs(null) }));
    expect([asked.o.totals.net, asked.f.left, asked.o.totals.kept, asked.o.unsettled.length]).toEqual([800, 800, 0, 2]);
  });

  it('the price cleared after "Paid": asked like a lowered one, and nothing counts until it is answered', () => {
    for (const fee of [0, null]) {
      const cleared = (kept_amount: number | null) => both(read({ gigs: [gig({ id: 'g', fee, payment_status: 'paid', paid_on: '2026-10-12', paid_amount: 1000, kept_amount })] }));
      const { o, f } = cleared(null);
      expect([o.totals.collected, o.totals.net, f.left]).toEqual([0, 0, 0]);
      expect(o.unsettled).toMatchObject([{ eventId: 'g', paid: 1000, price: 0 }]);
      const said = cleared(1000);
      expect([said.o.totals.collected, said.o.totals.net, said.f.left, said.o.unsettled]).toEqual([1000, 1000, 1000, []]);
    }
  });

  it('a deposit over a price lowered later: asked, the price counts until it is answered, then what the client paid', () => {
    const lowered = (over: Record<string, unknown>) => both(read({ gigs: [gig({ id: 'g', fee: 200, deposit_amount: 300, deposit_paid: true, deposit_paid_on: '2026-08-01', ...over })] }));
    const asked = lowered({});
    expect([asked.o.totals.net, asked.f.left, asked.o.totals.toCollect]).toEqual([200, 200, 0]);
    expect(asked.o.unsettled).toMatchObject([{ eventId: 'g', paid: 300, price: 200 }]);
    const kept = lowered({ kept_amount: 300 });
    expect([kept.o.totals.net, kept.f.left, kept.o.totals.toCollect, kept.o.unsettled]).toEqual([300, 300, 0, []]);
    const back = lowered({ kept_amount: 200 });
    expect([back.o.totals.net, back.f.left, back.o.unsettled]).toEqual([200, 200, []]);
    // Less than the price had come in: the rest is to collect.
    const less = lowered({ kept_amount: 150 });
    expect([less.o.totals.collected, less.o.totals.toCollect, less.o.unsettled]).toEqual([150, 50, []]);
    // What the quote recorded as received is what counts; called off, how much was kept is its own question.
    expect(lowered({ deposit_amount: 60, deposit_received_amount: 300 }).o.unsettled).toMatchObject([{ paid: 300, price: 200 }]);
    expect(lowered({ status: 'cancelled' }).o.unsettled).toEqual([]);
    // Marked paid before it was answered: paid at the price, and the deposit still says more.
    expect(lowered({ payment_status: 'paid', paid_amount: 200, paid_on: '2026-10-12' }).o.unsettled).toMatchObject([{ paid: 300, price: 200 }]);
  });

  it('what is still to collect and still to pay is the whole difference', () => {
    const rows = read({
      gigs: [
        gig({ id: 'open', deposit_amount: 300, deposit_paid: true, deposit_paid_on: '2026-08-01' }),
        gig({ id: 'raised', payment_status: 'paid', fee: 700, paid_on: '2026-10-12', paid_amount: 600 }),
        gig({ id: 'off', status: 'cancelled', payment_status: 'paid', paid_on: '2026-05-04', paid_amount: 1000, kept_amount: 600 }),
      ],
      payouts: [pay('open', 'leo', 250, null), pay('raised', 'leo', 200, '2026-10-13'), pay('off', 'leo', 400, '2026-05-06')],
      expenses: [cost('van', 'open', 80, '2026-10-10')],
    });
    const { o, f } = both(rows);
    const toPay = o.musicians.reduce((n, m) => n + m.due, 0);
    expect([o.totals.toCollect, toPay]).toEqual([800, 250]);
    expect(o.totals.net).toBe(f.left + o.totals.toCollect - toPay);
  });
});
