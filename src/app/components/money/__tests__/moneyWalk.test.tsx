/**
 * One gig's money, walked through every door, on a copy of 338's trigger and of 342's formula. After every step the
 * gig, Money, the balance to ask, the receipt and the client's page must say the same sums, and the true ones. One
 * check per function let three doors through that lost "they only paid $500 of the deposit".
 */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const TODAY = '2027-02-01';
const db = vi.hoisted(() => ({ row: {} as Row, lose: 0, silent: false, now: 0 }));

/** 338's trigger, line by line. */
const trigger = (o: Row, v: Row): Row => {
  const n = { ...o, ...v };
  const paid = n.payment_status === 'paid';
  const was = o.payment_status === 'paid';
  const said = n.paid_amount != null && n.paid_amount !== o.paid_amount;
  const off = n.status === 'cancelled' && o.status !== 'cancelled';
  if (!paid && !n.deposit_paid) n.kept_amount = null;
  else if (n.kept_amount === o.kept_amount && (paid !== was || said || off || n.deposit_paid !== o.deposit_paid || n.deposit_amount !== o.deposit_amount)) n.kept_amount = null;
  if (!paid) n.paid_amount = null;
  else if (!was) { if (!said) n.paid_amount = Number(n.fee) > 0 ? n.fee : null; }
  else if (n.fee !== o.fee) n.paid_amount = n.paid_amount ?? (Number(o.fee) > 0 ? o.fee : null);
  if (n.paid_amount == null || !(Number(n.paid_later_amount) > 0)) Object.assign(n, { paid_later_amount: null, paid_later_on: null });
  else {
    if (n.paid_later_on == null || (n.paid_later_amount !== o.paid_later_amount && n.paid_later_on === o.paid_later_on)) n.paid_later_on = TODAY;
    n.paid_later_amount = Math.min(Number(n.paid_later_amount), Number(n.paid_amount));
  }
  if (n.kept_amount != null && Number(n.kept_amount) > Number(paid ? n.paid_amount ?? n.fee : n.deposit_amount)) throw new Error('kept_amount is more than what the client had paid');
  return n;
};
const lost = { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } };
const save = (v: Row) => {
  // `lose`: writes that never arrive. `silent`: one that does, and its answer is lost.
  if (db.lose > 0) return (db.lose--, lost);
  db.row = trigger(db.row, v);
  if (db.silent) return ((db.silent = false), lost);
  return { data: [{ id: 'g1' }], error: null };
};

vi.mock('@/lib/supabase', () => {
  const chain = (v: Row) => {
    let done: ReturnType<typeof save> | undefined;
    const q: Record<string, unknown> = {};
    for (const k of ['eq', 'in', 'select']) q[k] = () => q;
    q.then = (ok: (r: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(() => (done ??= save(v))).then(ok, no);
    return q;
  };
  return {
    supabase: {
      from: (table: string) => ({
        update: chain,
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: table === 'quote_links' ? { deposit_received_amount: 800 } : { quote_id: 'q1', status: db.row.status }, error: null }),
            // The nights a residency's end calls off.
            gt: () => ({ neq: () => ({ limit: async () => ({ data: [{ id: 'g1' }], error: null }) }) }),
          }),
        }),
      }),
      rpc: async (fn: string, args: { p_save?: Row; p_paid?: boolean }) => {
        if (fn === 'bw_event_private') return { data: [{ event_id: 'g1', private: { ...db.row } }], error: null };
        // 185: the gig follows the balance. 263: a residency's end calls its nights off.
        const r = save(fn === 'bw_end_gig_series' ? { status: 'cancelled' } : fn === 'bw_quote_balance_mark_paid' ? { deposit_paid: true, payment_status: args.p_paid ? 'paid' : 'partial' } : args.p_save!.fee === undefined ? { payment_status: args.p_save!.payment_status } : { payment_status: args.p_save!.payment_status, fee: args.p_save!.fee });
        return r.error ? r : { data: 1, error: null, status: 200 };
      },
    },
  };
});
vi.mock('@/lib/appToast', () => ({ showAppToast: () => undefined }));

import { clientPayments, parseOverviewRows } from '@/lib/moneyOverview';
import { depositToCount, inHand, paidGigOf, tellPriceSaved } from '@/lib/paidAmount';
import { keepSaid, setGigPaid, setRestPaid, setSaidPaid, settleOwed } from '@/lib/services/gigPayment';
import { changeGigStatus } from '@/lib/services/gigStatus';
import { markQuoteBalancePaid } from '@/lib/services/quoteLinks';
import { newFeeSave, sendFeeSave } from '@/lib/services/eventFees';
import { cancelNight, endResidency, markNightsPaid } from '@/lib/services/residency';
import { PaidPriceHost } from '../PaidPriceSheet';

const DEPOSIT = 800;
/** 342: deposit_paid_amount on the client's page. */
const page = (r: Row): number => {
  if (r.status === 'cancelled') return DEPOSIT;
  const kept = r.kept_amount as number | null;
  const later = r.paid_later_amount as number | null;
  const first = (kept != null || later != null) && r.paid_amount != null ? (r.paid_amount as number) - (later ?? 0) : null;
  return Math.min(DEPOSIT, ...[kept, first].filter((x): x is number => x != null));
};
const sums = () => {
  const r = db.row;
  const g = { ...paidGigOf(r, DEPOSIT), cancelled: r.status === 'cancelled' };
  const pays = clientPayments(parseOverviewRows({ gigs: [{ id: 'g1', event_type: 'gig', event_date: '2027-01-20', deposit_received_amount: DEPOSIT, paid_on: '2027-01-25', deposit_paid_on: '2026-12-10', ...r }] }));
  const money = pays.map((p) => p.amount);
  return {
    money,
    gig: inHand(g).paid,
    page: page(r),
    ...(r.payment_status === 'paid' ? { receipt: inHand(g).paid } : { asked: Math.max(0, Number(r.fee) - depositToCount(DEPOSIT, r)) }),
  };
};
/** The client's money, by the moment it came. */
const says = (...came: number[]) => {
  const all = came.reduce((a, b) => a + b, 0);
  expect(sums()).toEqual({
    money: came.filter(Boolean),
    gig: all,
    page: db.row.status === 'cancelled' ? DEPOSIT : came[0],
    ...(db.row.payment_status === 'paid' ? { receipt: all } : { asked: Math.max(0, Number(db.row.fee) - came[0]) }),
  });
};
/** A price saved on any screen, with the question's host open as in the app. */
const price = async (fee: number) => {
  db.row = trigger(db.row, { fee });
  const kept = db.row.kept_amount;
  await act(async () => {
    tellPriceSaved('g1');
    for (let i = 0; i < 20; i++) await Promise.resolve();
  });
  expect(db.row.kept_amount).toBe(kept);
};
const answer = async (n: number) => expect((await setSaidPaid('g1', n)).error).toBeNull();
const openHost = () => render(<PaidPriceHost gigOf={() => ({ status: String(db.row.status), currency: 'USD' })} />);
const asks = () => screen.queryByTestId('paid-price')?.textContent ?? null;

const doors: Record<string, (paid: boolean) => Promise<{ error: unknown }>> = {
  'the gig': (paid) => setGigPaid('g1', paid),
  'the balance sheet': (paid) => keepSaid(['g1'], paid ? 'paid' : 'notPaid', () => markQuoteBalancePaid('q1', paid)),
  'a residency month': (paid) => markNightsPaid(['g1'], paid, TODAY),
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(db, { lose: 0, silent: false });
  db.row = { status: 'confirmed', currency: 'USD', fee: 1000, payment_status: 'partial', deposit_paid: true, deposit_amount: DEPOSIT, paid_amount: null, paid_later_amount: null, paid_later_on: null, kept_amount: null };
  openHost();
});
afterEach(cleanup);

describe.each(Object.entries(doors))('one gig through %s', (_, mark) => {
  it('a deposit, the price down, an answer, up, down, the balance in, not paid after all, called off', async () => {
    says(800);
    await price(500);
    expect(asks()).toBe('$800 was marked as paid, the price is now $500.');
    await answer(500);
    says(500);
    // The same price saved again, up, and up again.
    for (const fee of [500, 550, 1200]) {
      await price(fee);
      says(500);
    }
    // The $700 came in, not after all, and in again.
    for (let i = 0; i < 2; i++) {
      expect((await mark(true)).error).toBeNull();
      says(500, 700);
      expect((await mark(false)).error).toBeNull();
      says(500);
    }
    expect((await mark(true)).error).toBeNull();
    // $600 of it was given back: off what came last.
    await price(600);
    await answer(600);
    says(500, 100);
    expect((await mark(false)).error).toBeNull();
    says(500);
    expect(await changeGigStatus('g1', 'cancelled')).toBe('done');
    says(500);
    expect(await changeGigStatus('g1', 'confirmed')).toBe('done');
    says(500);
  });

  it('nothing had come in of it: the same', async () => {
    await price(500);
    await answer(0);
    says(0);
    await mark(true);
    says(0, 500);
    await mark(false);
    says(0);
  });

  it('nobody has said anything: nothing is said for them', async () => {
    await mark(true);
    says(800, 200);
    await mark(false);
    expect(db.row.kept_amount).toBeNull();
    says(800);
    await price(500);
    await mark(true);
    await mark(false);
    // Still not settled: the question stays open.
    expect(db.row.kept_amount).toBeNull();
  });

  it('the answer can’t be written after it, or its own answer is lost: it waits here, and is right again once online', async () => {
    await price(500);
    await answer(500);
    await price(1200);
    // The change arrives, the two tries after it don't.
    const at = db.row;
    for (const paid of [true, false]) {
      const real = db.row;
      const change = mark(paid);
      // Lost from the write after the change on.
      while (db.row === real) await Promise.resolve();
      db.lose = 2;
      await change;
      expect(db.lose).toBe(0);
      expect(db.row.kept_amount).toBeNull();
      await settleOwed();
      if (paid) says(500, 700);
      else says(500);
    }
    db.row = at;
    db.silent = true;
    expect((await mark(true)).error).toBeTruthy();
    expect(db.row.payment_status).toBe('paid');
    await settleOwed();
    says(500, 700);
    expect(localStorage.getItem('bw-money-owed')).toBeNull();
  });
});

it('an answer over the price: 600 of $800 at $500, at $550 and at $1,200, asked again with what was answered', async () => {
  await price(500);
  await answer(600);
  expect(db.row.kept_amount).toBe(600);
  await price(550);
  expect(db.row.kept_amount).toBe(600);
  expect(sums()).toMatchObject({ gig: 600, page: 600, money: [600] });
  await price(520);
  expect(asks()).toBe('The client had paid $600, the price is now $520.');
  expect(db.row.kept_amount).toBe(600);
  await price(1200);
  says(600);
});

it('paid, answered, taken off by mistake and put back: the same as before, also what came later', async () => {
  await price(500);
  await answer(500);
  await price(600);
  await setGigPaid('g1', true);
  await price(900);
  expect((await setRestPaid('g1')).error).toBeNull();
  const before = { ...db.row };
  const off = await setGigPaid('g1', false);
  says(500);
  await off.undo!();
  expect({ ...db.row, paid_on: undefined }).toEqual({ ...before, paid_on: undefined });
  says(500, 400);
});

it('its price to be decided again: not a question about $0, and what had come in of the deposit stays said', async () => {
  const toDecide = () => sendFeeSave('g1', newFeeSave({ members: [] }), { fee: 0, payment_status: 'tbd' });
  await price(500);
  await answer(500);
  await price(1200);
  await setGigPaid('g1', true);
  says(500, 700);
  cleanup();
  openHost();
  expect(await toDecide()).toEqual({ kind: 'saved' });
  await price(0);
  expect(asks()).toBeNull();
  says(500);
  // The save arrives and its answer is lost: sent again from the queue, the answer is still there.
  db.row = trigger(db.row, { fee: 1200, payment_status: 'partial' });
  await setGigPaid('g1', true);
  db.silent = true;
  expect((await toDecide()).kind).toBe('noAnswer');
  expect(await toDecide()).toEqual({ kind: 'saved' });
  says(500);
});

it.each([
  ['the gig', () => changeGigStatus('g1', 'cancelled')],
  ['a residency’s night', () => cancelNight('g1')],
  ['the end of a residency', () => endResidency('s1', '2027-01-10', 'k')],
])('called off from %s: $500 had come in, and $500 is the most it counts', async (_, off) => {
  await price(500);
  await answer(500);
  await off();
  expect(db.row.status).toBe('cancelled');
  says(500);
});

it('called off with no signal for the second write, or another admin answering meanwhile: never $800 in silence', async () => {
  await price(500);
  await answer(500);
  const real = db.row;
  const off = changeGigStatus('g1', 'cancelled');
  while (db.row === real) await Promise.resolve();
  db.lose = 2;
  expect(await off).toBe('done');
  const waiting = db.row;
  await settleOwed();
  says(500);
  // Somebody said how much was kept before this device was back.
  localStorage.setItem('bw-money-owed', JSON.stringify([{ eventId: 'g1', values: { kept_amount: 500 }, still: { deposit_paid: true, kept_amount: null }, at: Date.now() }]));
  db.row = trigger(waiting, { kept_amount: 200 });
  await settleOwed();
  expect(db.row.kept_amount).toBe(200);
  expect(localStorage.getItem('bw-money-owed')).toBeNull();
});
