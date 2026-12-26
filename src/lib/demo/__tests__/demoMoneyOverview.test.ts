/**
 * Plan F6: the demo band has a money overview worth looking at (a deposit
 * in, a client late, paid and unpaid musicians, a gig expense), and its
 * client answers bw_money_overview (212) like the database: admins only.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';
import { moneyOverview, parseOverviewRows } from '@/lib/moneyOverview';
import { gigBandFund } from '@/lib/gigExpenses';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

describe('demo client: money overview (212)', () => {
  let c: any;
  let band: string;
  const today = new Date();
  // A window around today, so the test holds on January 1 too.
  const from = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 120));
  const to = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 120));
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    band = (await c.from('bands').select('id').limit(1)).data[0].id;
  });
  const read = () => c.rpc('bw_money_overview', { p_band_id: band, p_from: from, p_to: to });

  it('returns the band gigs with their money, never rehearsals', async () => {
    const { data, error } = await read();
    expect(error).toBeNull();
    const rows = parseOverviewRows(data);
    const titles = rows.gigs.map((g) => g.title);
    expect(titles).toEqual(expect.arrayContaining(['Hudson Valley Wedding', 'Summer Fest Opening', 'Private party — Montauk', 'Tech Summit Afterparty']));
    expect(titles).not.toContain('Weekly rehearsal');
    expect(titles).not.toContain('Vocal lesson');
    const wedding = rows.gigs.find((g) => g.title === 'Hudson Valley Wedding')!;
    expect(wedding).toMatchObject({ fee: 3200, depositPaid: true, depositAmount: 960, paymentStatus: 'partial', clientName: 'Emma Parker' });
    expect(wedding.depositPaidOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(wedding.quoteId).toBeTruthy();
    expect(rows.payouts.filter((p) => p.eventId === wedding.id)).toHaveLength(5);
    expect(rows.expenses.some((e) => e.title === 'Van rental')).toBe(true);
  });

  it('Montauk: the deposit is in, the rest is still to collect; its profit is the gig card’s band fund', async () => {
    const rows = parseOverviewRows((await read()).data);
    const montauk = rows.gigs.find((g) => g.title === 'Private party — Montauk')!;
    const year = Number(montauk.date.slice(0, 4));
    const o = moneyOverview(rows, { year, today: ymd(today) });
    const line = o.gigs.find((g) => g.id === montauk.id)!;
    expect(line).toMatchObject({ fee: 2200, received: 700, due: 1500, expenses: 180 });
    expect(line.profit).toBe(gigBandFund(2200, line.musicians, [{ amount: 180 }]));
    const owes = o.owing.find((x) => x.eventId === montauk.id)!;
    expect(owes).toMatchObject({ client: 'Alex Rivera', due: 1500, state: 'collect', late: false, daysLate: 0, asked: false });
    expect(owes.since).toBe(montauk.date);
  });

  it('privacy: a member of the band is refused and gets no rows', async () => {
    const me = (await c.from('band_members').select('id').eq('user_id', DEMO_USER.id).limit(1)).data[0];
    await c.from('band_members').update({ role: 'member' }).eq('id', me.id);
    const res = await read();
    // The demo keeps its data in memory across tests: give the role back.
    await c.from('band_members').update({ role: 'admin' }).eq('id', me.id);
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe('42501');
  });

  it('refuses a period that ends before it starts', async () => {
    const res = await c.rpc('bw_money_overview', { p_band_id: band, p_from: to, p_to: from });
    expect(res.error?.message).toMatch(/Invalid period/);
  });
});
