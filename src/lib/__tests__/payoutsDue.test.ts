import { describe, it, expect } from 'vitest';
import { payoutsDue, type PayoutsDueInput } from '../payoutsDue';

const now = new Date(2026, 11, 14, 12, 0); // Mon 14 Dec 2026, noon

const gig = (id: string, date: string, extra: Partial<PayoutsDueInput['gigs'][number]> = {}) => ({
  id,
  band_id: 'band',
  title: `Gig ${id}`,
  event_type: 'gig',
  status: 'confirmed',
  event_date: date,
  start_time: '20:00',
  end_time: '23:00',
  ...extra,
});

const base: PayoutsDueInput = {
  gigs: [gig('g1', '2026-12-12')],
  members: [
    { event_id: 'g1', user_id: 'me', status: 'confirmed' },
    { event_id: 'g1', user_id: 'marta', status: 'confirmed' },
    { event_id: 'g1', user_id: 'omar', status: 'pending' },
    { event_id: 'g1', user_id: 'sara', status: 'declined' },
    { event_id: 'g1', user_id: 'paid', status: 'confirmed' },
    { event_id: 'g1', user_id: 'free', status: 'confirmed' },
  ],
  money: [
    { event_id: 'g1', user_id: 'me', fee: 360, paid_at: null },
    { event_id: 'g1', user_id: 'marta', fee: 450, paid_at: null },
    { event_id: 'g1', user_id: 'omar', fee: 360, paid_at: null },
    { event_id: 'g1', user_id: 'sara', fee: 360, paid_at: null },
    { event_id: 'g1', user_id: 'paid', fee: 360, paid_at: '2026-12-13T10:00:00Z' },
    { event_id: 'g1', user_id: 'free', fee: 0, paid_at: null },
  ],
  now,
  viewerId: 'me',
  isAdmin: true,
};

describe('payoutsDue', () => {
  it('owes only confirmed musicians with a fee who are not paid yet', () => {
    const [g] = payoutsDue(base);
    expect(g.eventId).toBe('g1');
    expect(g.payouts.map((p) => p.userId)).toEqual(['me', 'marta']);
    expect(g.total).toBe(810);
  });

  it('shows a member only their own payout, never the others', () => {
    const r = payoutsDue({ ...base, isAdmin: false });
    expect(r).toHaveLength(1);
    expect(r[0].payouts).toEqual([{ userId: 'me', fee: 360 }]);
    expect(r[0].total).toBe(360);
    expect(payoutsDue({ ...base, isAdmin: false, viewerId: 'omar' })).toEqual([]);
  });

  it('waits until the gig is over', () => {
    expect(payoutsDue({ ...base, gigs: [gig('g1', '2026-12-14')] })).toEqual([]);
    expect(payoutsDue({ ...base, gigs: [gig('g1', '2026-12-20')] })).toEqual([]);
  });

  it('counts a show past midnight as over only once it ends', () => {
    const late = [gig('g1', '2026-12-13', { start_time: '21:00', end_time: '02:00' })];
    expect(payoutsDue({ ...base, gigs: late, now: new Date(2026, 11, 14, 1, 0) })).toEqual([]);
    expect(payoutsDue({ ...base, gigs: late, now: new Date(2026, 11, 14, 2, 0) })).toHaveLength(1);
  });

  it('counts gigs saved with their kind (club, wedding…) as gigs', () => {
    for (const event_type of ['club', 'Wedding', 'pub', 'corporate', null]) {
      expect(payoutsDue({ ...base, gigs: [gig('g1', '2026-12-12', { event_type })] })).toHaveLength(1);
    }
  });

  it('skips cancelled gigs, quotes, rehearsals and personal gigs', () => {
    for (const extra of [
      { status: 'cancelled' },
      { status: 'tentative' },
      { status: 'draft' },
      { event_type: 'rehearsal' },
      { event_type: 'quote' },
      { band_id: null },
    ]) {
      expect(payoutsDue({ ...base, gigs: [gig('g1', '2026-12-12', extra)] })).toEqual([]);
    }
    expect(payoutsDue({ ...base, gigs: [gig('g1', '2026-12-12', { status: 'completed' })] })).toHaveLength(1);
  });

  it('drops a gig once everyone is paid', () => {
    const money = base.money.map((m) => ({ ...m, paid_at: '2026-12-13T10:00:00Z' }));
    expect(payoutsDue({ ...base, money })).toEqual([]);
  });

  it('lists the oldest gig first', () => {
    const r = payoutsDue({
      ...base,
      gigs: [gig('new', '2026-12-12'), gig('old', '2026-11-28')],
      members: [
        { event_id: 'new', user_id: 'me', status: 'confirmed' },
        { event_id: 'old', user_id: 'me', status: 'confirmed' },
      ],
      money: [
        { event_id: 'new', user_id: 'me', fee: 100, paid_at: null },
        { event_id: 'old', user_id: 'me', fee: 200, paid_at: null },
      ],
    });
    expect(r.map((g) => g.eventId)).toEqual(['old', 'new']);
  });

  it('needs the fee row: no money row means nothing is shown (never €0)', () => {
    expect(payoutsDue({ ...base, money: [] })).toEqual([]);
  });
});

// ── M1 (221): locked shares, and payouts waiting for "Received" ────────────
import { payoutsAwaiting } from '../payoutsDue';
import { yourTurn } from '../yourTurn';

describe('M1: locked shares on Home', () => {
  it('an admin sees the gig as locked while the client has not paid in full', () => {
    expect(payoutsDue({ ...base, locked: new Set(['g1']) })[0].locked).toBe(true);
    expect(payoutsDue({ ...base, locked: new Set(['other']) })[0].locked).toBeUndefined();
    expect(payoutsDue(base)[0].locked).toBeUndefined();
  });
  it('a member is never told about the client’s payment', () => {
    const [mine] = payoutsDue({ ...base, isAdmin: false, locked: new Set(['g1']) });
    expect(mine.payouts).toEqual([{ userId: 'me', fee: 360 }]);
    expect('locked' in mine).toBe(false);
  });
});

describe('M1: paid but not confirmed', () => {
  // Sent to Marta 4 days ago and to Omar yesterday; "paid" confirmed; "old" is from before 221 (no receipts read).
  const money: PayoutsDueInput['money'] = [
    { event_id: 'g1', user_id: 'me', fee: 360, paid_at: '2026-12-13T10:00:00Z', received_at: null },
    { event_id: 'g1', user_id: 'marta', fee: 450, paid_at: '2026-12-10T10:00:00Z', received_at: null },
    { event_id: 'g1', user_id: 'omar', fee: 360, paid_at: '2026-12-13T12:00:00Z', received_at: null },
    { event_id: 'g1', user_id: 'paid', fee: 360, paid_at: '2026-12-09T10:00:00Z', received_at: '2026-12-09T20:00:00Z' },
    { event_id: 'g1', user_id: 'old', fee: 300, paid_at: '2026-06-01T10:00:00Z' },
    { event_id: 'g1', user_id: 'free', fee: 0, paid_at: null, received_at: null },
  ];
  const input = { ...base, money };

  it('open until the member confirms: nothing is due, the payout waits', () => {
    expect(payoutsDue(input)).toEqual([]);
    const waiting = payoutsAwaiting(input);
    expect(waiting.map((w) => [w.userId, w.overdue])).toEqual([['marta', true], ['omar', false]]);
    expect(waiting[0]).toMatchObject({ eventId: 'g1', title: 'Gig g1', fee: 450, paidAt: '2026-12-10T10:00:00Z' });
  });
  it('confirmed → closed; a payout from before 221 stays closed', () => {
    const ids = payoutsAwaiting(input).map((w) => w.userId);
    expect(ids).not.toContain('paid');
    expect(ids).not.toContain('old');
  });
  it('a member sees only their own, and at once', () => {
    expect(payoutsAwaiting({ ...input, isAdmin: false })).toEqual([
      { eventId: 'g1', title: 'Gig g1', date: '2026-12-12', userId: 'me', fee: 360, paidAt: '2026-12-13T10:00:00Z', overdue: false },
    ]);
    expect(payoutsAwaiting({ ...input, isAdmin: false, viewerId: 'paid' })).toEqual([]);
    expect(payoutsAwaiting({ ...input, isAdmin: false, viewerId: 'marta' }).map((w) => [w.userId, w.overdue])).toEqual([['marta', true]]);
  });
  it('an admin is not asked to confirm what they paid themselves', () => {
    expect(payoutsAwaiting(input).map((w) => w.userId)).not.toContain('me');
  });

  it('"Your turn": the member confirms at once, with a reminder after 3 days', () => {
    const turn = (viewerId: string) =>
      yourTurn({ today: '2026-12-14', userId: viewerId, isAdmin: false, events: [], awaiting: payoutsAwaiting({ ...input, isAdmin: false, viewerId }) });
    expect(turn('omar')).toEqual([
      { kind: 'received', id: 'received-g1', eventId: 'g1', title: 'Gig g1', date: '2026-12-12', amount: 360, reminder: false, sortKey: '2026-12-13T12:00:00Z' },
    ]);
    expect(turn('marta')[0]).toMatchObject({ kind: 'received', amount: 450, reminder: true });
    expect(turn('paid')).toEqual([]);
  });
  it('"Your turn": the admin is reminded after 3 days, of who has not confirmed', () => {
    const items = yourTurn({ today: '2026-12-14', userId: 'me', isAdmin: true, events: [], awaiting: payoutsAwaiting(input) });
    expect(items).toEqual([
      { kind: 'unconfirmed', id: 'unconfirmed-g1', eventId: 'g1', title: 'Gig g1', date: '2026-12-12', total: 450, userIds: ['marta'], sortKey: '2026-12-10T10:00:00Z' },
    ]);
    // Three days later Omar is late too.
    const later = yourTurn({ today: '2026-12-17', userId: 'me', isAdmin: true, events: [], awaiting: payoutsAwaiting({ ...input, now: new Date(2026, 11, 17, 12, 0) }) });
    expect(later[0]).toMatchObject({ kind: 'unconfirmed', total: 810, userIds: ['marta', 'omar'] });
  });
  it('"Your turn": who says it hasn’t arrived comes first, by name, and at once; not among the ones only waiting', () => {
    const awaiting = payoutsAwaiting({ ...input, now: new Date(2026, 11, 17, 12, 0) }).map((a) => (a.userId === 'omar' ? { ...a, flaggedAt: '2026-12-14T09:00:00Z', name: 'Omar B.' } : a));
    const items = yourTurn({ today: '2026-12-17', userId: 'me', isAdmin: true, events: [], awaiting });
    expect(items.map((i) => i.kind)).toEqual(['notArrived', 'unconfirmed']);
    expect(items[0]).toMatchObject({ kind: 'notArrived', eventId: 'g1', userId: 'omar', name: 'Omar B.', amount: 360, since: '2026-12-14T09:00:00Z' });
    expect(items[1]).toMatchObject({ kind: 'unconfirmed', total: 450, userIds: ['marta'] });
    // Said the day it was sent: no three days to wait.
    const today = payoutsAwaiting(input).map((a) => (a.userId === 'omar' ? { ...a, flaggedAt: '2026-12-14T09:00:00Z' } : a));
    expect(yourTurn({ today: '2026-12-14', userId: 'me', isAdmin: true, events: [], awaiting: today })[0]).toMatchObject({ kind: 'notArrived', userId: 'omar' });
  });
});

// Final total audit #4: Home's payout rows say the gig's own currency.
describe('payouts in the gig’s currency', () => {
  it('due, sent and Your turn carry the gig’s currency', () => {
    const eur = { ...base, gigs: [gig('g1', '2026-12-12', { currency: 'eur' })] };
    expect(payoutsDue(eur)[0].currency).toBe('EUR');
    const sent = { ...eur, isAdmin: false, money: [{ event_id: 'g1', user_id: 'me', fee: 360, paid_at: '2026-12-13T10:00:00Z', received_at: null }] };
    const waiting = payoutsAwaiting(sent);
    expect(waiting[0].currency).toBe('EUR');
    const items = yourTurn({ today: '2026-12-14', userId: 'me', isAdmin: false, events: [], payouts: payoutsDue(eur), awaiting: waiting });
    expect(items.map((i) => (i as { currency?: string }).currency)).toEqual(['EUR', 'EUR']);
  });
  it('a gig with no currency stays as it was', () => {
    expect('currency' in payoutsDue(base)[0]).toBe(false);
  });
});
