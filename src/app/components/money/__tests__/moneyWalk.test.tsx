/**
 * One gig's money, walked through every door, on a copy of 338's trigger and of 342's formula. After every step what
 * people read must be the same sums, and the true ones: Money's own tiles, the balance sheet as it opens on the gig,
 * the lines of the receipt it makes, "The client had paid" on a gig called off, and the client's page (quote.ts) on
 * what 342 gives it. Each is the real screen: a function compared with itself let a receipt of $800 through for a
 * client who had paid $1,000.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const TODAY = '2027-02-01';
const db = vi.hoisted(() => ({ row: {} as Row, notes: 0, link: {} as Row, deposit: 800, lose: 0, stuck: false, silent: false, read: null as null | (() => void), pdf: null as Blob | null }));

/** 338's trigger, line by line. */
const trigger = (o: Row, v: Row): Row => {
  const n = { ...o, ...v };
  const paid = n.payment_status === 'paid';
  const was = o.payment_status === 'paid';
  if (paid && !was && n.paid_on === o.paid_on) n.paid_on = TODAY;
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
  // `lose`: writes that never arrive. `stuck`: only the changes themselves do, not what is written after them. `silent`: one that does, and its answer is lost.
  if (db.lose > 0) return (db.lose--, lost);
  if (db.stuck && !('status' in v) && !('payment_status' in v)) return lost;
  db.row = { ...trigger(db.row, v), updated_at: `v${++db.notes}` };
  if (db.silent) return ((db.silent = false), lost);
  return { data: [{ id: 'g1' }], error: null };
};

vi.mock('@/lib/supabase', () => {
  const chain = (v: Row) => {
    let done: ReturnType<typeof save> | { data: never[]; error: null } | undefined;
    let at: unknown;
    const q: Record<string, unknown> = {};
    for (const k of ['in', 'select']) q[k] = () => q;
    // 081: only the public columns can be a filter.
    q.eq = (k: string, value: unknown) => {
      if (!['id', 'updated_at', 'status'].includes(k)) throw new Error(`permission denied for column ${k}`);
      if (k === 'updated_at') at = value;
      return q;
    };
    q.then = (ok: (r: unknown) => unknown, no: (e: unknown) => unknown) =>
      Promise.resolve().then(() => (done ??= at !== undefined && at !== db.row.updated_at ? { data: [], error: null } : save(v))).then(ok, no);
    return q;
  };
  const one = async (table: string) => ({
    data: table === 'quote_links' ? { ...db.link, deposit_received_amount: db.deposit } : table === 'quotes' ? { converted_to_event_id: 'g1' } : { id: 'g1', quote_id: 'q1', event_date: '2027-01-20', ...db.row },
    error: null,
  });
  return {
    supabase: {
      from: (table: string) => ({
        update: chain,
        select: () => ({
          eq: () => ({
            maybeSingle: () => one(table),
            order: async () => ({ data: [], error: null }),
            // The nights a residency's end calls off.
            gt: () => ({ neq: () => ({ limit: async () => ({ data: [{ id: 'g1' }], error: null }) }) }),
          }),
        }),
      }),
      rpc: async (fn: string, args: { p_save?: Row; p_paid?: boolean }) => {
        if (fn === 'bw_event_private') {
          const { status: _, updated_at: __, currency: ___, ...mine } = db.row;
          const then = db.read;
          db.read = null;
          then?.();
          return { data: [{ event_id: 'g1', private: mine }], error: null };
        }
        if (fn === 'bw_quote_balance_mark_paid' && !db.lose) db.link = { ...db.link, balance_paid_at: args.p_paid ? '2027-02-01T15:00:00Z' : null };
        // 185: the gig follows the balance. 263: a residency's end calls its nights off.
        const r = save(fn === 'bw_end_gig_series' ? { status: 'cancelled' } : fn === 'bw_quote_balance_mark_paid' ? { deposit_paid: true, payment_status: args.p_paid ? 'paid' : 'partial' } : args.p_save!.fee === undefined ? { payment_status: args.p_save!.payment_status } : { payment_status: args.p_save!.payment_status, fee: args.p_save!.fee });
        return r.error ? r : { data: 1, error: null, status: 200 };
      },
    },
  };
});
vi.mock('@/lib/appToast', () => ({ showAppToast: () => undefined }));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), shareFile: async (b: Blob) => void (db.pdf = b) }));
vi.mock('@/lib/services/pricing', async (orig) => ({ ...(await orig<typeof import('@/lib/services/pricing')>()), getBandPricing: async () => ({ currency: 'USD', stripe_payment_link: '', bank_account_holder: '', bank_iban: '' }) }));
vi.mock('@/lib/services/acceptedVersion', () => ({ acceptedView: async () => ({ patch: {}, apart: [] }) }));
vi.setConfig({ testTimeout: 120_000 });

import { clientPayments, moneyOverview, parseOverviewRows } from '@/lib/moneyOverview';
import { pageListeners } from '@/test/pageListeners';
import { supabase } from '@/lib/supabase';
import { setActiveCurrency } from '@/lib/currency';
import { cameInOf, paidGigOf, tellPriceSaved } from '@/lib/paidAmount';
import { GIG_PAID_CHANGED, owedCount, keepSaid, setGigPaid, setRestPaid, setKept, setSaidPaid, settleOwed } from '@/lib/services/gigPayment';
import { changeGigStatus } from '@/lib/services/gigStatus';
import { markQuoteBalancePaid } from '@/lib/services/quoteLinks';
import { newFeeSave, sendFeeSave } from '@/lib/services/eventFees';
import { cancelNight, endResidency, markNightsPaid } from '@/lib/services/residency';
import { KeptMoney } from '../KeptMoney';
import { MoneyTilesCard } from '../MoneyOverviewCards';
import { PaidPriceHost } from '../PaidPriceSheet';
import { BalanceRequestSheet } from '@/app/components/quotes/BalanceRequestSheet';

const dollars = (text: string | null | undefined) => [...(text ?? '').matchAll(/\$([\d,]+(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, '')));

/** 342: deposit_paid_amount on the client's page. */
const pageAmount = (r: Row): number => {
  if (r.status === 'cancelled') return db.deposit;
  const kept = r.kept_amount as number | null;
  const later = r.paid_later_amount as number | null;
  const first = (kept != null || later != null) && r.paid_amount != null ? (r.paid_amount as number) - (later ?? 0) : null;
  return Math.min(db.deposit, ...[kept, first].filter((x): x is number => x != null));
};
/** The deposit step of the client's page itself, on what the page function returns; null: the step is gone (none of it came in). */
const clientReads = async (): Promise<number | null> => {
  const app = document.createElement('main');
  app.id = 'app';
  document.body.append(app);
  window.history.replaceState(null, '', `/quote.html?t=${'b'.repeat(64)}&l=en`);
  const snapshot = {
    v: 1, ref: 'Q-1', title: 'Rooftop wedding', date: '2027-01-20', venue: 'The Foundry', city: 'Long Island City, NY', items: [{ label: 'Live band', detail: '', amount: 1000 }], currency: 'USD',
    subtotal: 1000, discount: 0, net: 1000, vatLabel: '', vat: 0, total: 1000, totalLabel: '$1,000', deposit: { amount: 800, percent: 80, dueDate: null },
  };
  const view = {
    status: 'accepted', lang: 'en', band_name: 'Velvet Static', client_name: 'Jordan Lee', version: 1, accepted_name: 'Jordan Lee', accepted_at: '2026-12-01T15:00:00Z', expired: false, messages: [], quote: snapshot,
    deposit_paid: db.row.deposit_paid, deposit_paid_amount: pageAmount(db.row), deposit_paid_currency: 'USD',
  };
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal('fetch', async (url: string) => ({ ok: true, status: 200, json: async () => (String(url).includes('pdf_keys') ? {} : view) }));
  const every = vi.spyOn(window, 'setInterval').mockReturnValue(0 as never);
  const close = pageListeners();
  vi.resetModules();
  await import('@/quote');
  await waitFor(() => expect(app.querySelector('[data-step="accept"]')).toBeTruthy());
  const step = app.querySelector('[data-step="deposit"]')?.textContent;
  // Closed: nothing of it is left to answer when the app comes back to the front.
  close();
  every.mockRestore();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  app.remove();
  return step ? dollars(step)[0] : null;
};

const quote = {
  id: 'q1', quoteNumber: 'Q-1', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example', currency: 'USD', depositRequired: false, vatExempt: true,
  eventDate: '2027-01-20', eventName: 'Rooftop wedding', musicians: [], customItems: [],
};
/** The balance sheet as it opens on the gig now; `total`: the quote's, the gig's price when it isn't said. */
const openSheet = async (total = Number(db.row.fee) || 0) => {
  const ui = render(<BalanceRequestSheet open onClose={() => undefined} quote={{ ...quote, total, subtotal: total, baseFee: total } as never} eventId="g1" bandId="b1" bandName="Velvet Static" />);
  const dialog = await screen.findByRole('dialog', { name: 'Final balance' });
  await waitFor(() => expect(dialog.querySelector('[aria-busy="false"]')).toBeTruthy());
  return { ...ui, dialog, text: () => dialog.textContent ?? '' };
};
/** The lines of the receipt the sheet makes; or the sentence it has instead. */
const receipt = async (total?: number): Promise<Record<string, number> | string> => {
  const ui = await openSheet(total);
  const card = within(ui.dialog).getByTestId('balance-invoice');
  const button = within(card).queryByRole('button', { name: 'Receipt PDF' });
  if (!button) {
    ui.unmount();
    return card.querySelectorAll('span')[1].textContent!;
  }
  db.pdf = null;
  fireEvent.click(button);
  await waitFor(() => expect(db.pdf).toBeTruthy());
  const pdf = await new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsBinaryString(db.pdf!);
  });
  ui.unmount();
  const texts = [...pdf.matchAll(/\((.*?)\) Tj/g)].map((m) => m[1]);
  return Object.fromEntries(['Agreed total', 'Paid', 'Balance due'].filter((l) => texts.includes(l)).map((l) => [l, dollars(texts[texts.indexOf(l) + 1])[0]]));
};
/** The balance the client is asked, as the sheet sends it. */
const askBalance = (total: number, deposit: number, currency = 'USD') => {
  db.link = { ...db.link, balance_paid_at: null, balance_sent_at: '2027-01-21T15:00:00Z', balance_sent: { v: 1, currency, total, received: deposit ? [{ label: 'Deposit received', amount: deposit }] : [], other: 0, amount: total - deposit, amountLabel: '', dueDate: '2027-01-27', reference: '', bank: null, stripeUrl: null, cash: null, note: null } };
};

/** The client's money, by the moment it came: every screen says it. */
const says = async (...came: number[]) => {
  const all = came.reduce((a, b) => a + b, 0);
  const r = db.row;
  const off = r.status === 'cancelled';
  const rows = parseOverviewRows({ gigs: [{ id: 'g1', event_type: 'gig', event_date: '2027-01-20', deposit_received_amount: db.deposit, deposit_paid_on: '2027-01-05', ...r }] });
  expect(clientPayments(rows).map((p) => p.amount)).toEqual(came.filter(Boolean));
  const money = render(<MoneyTilesCard overview={moneyOverview(rows, { year: 2027, today: TODAY, currency: 'USD' })} />);
  if (off) expect(dollars(money.container.textContent?.match(/also includes [^ ]*/)?.[0])).toEqual([all]);
  else expect(dollars(money.getByTestId('money-tile-collected').textContent)).toEqual([all]);
  money.unmount();
  if (off) {
    const gig = render(<KeptMoney eventId="g1" client={{ ...paidGigOf(r, db.deposit), cancelled: true }} quoteId="q1" money={(n) => `$${n}`} />);
    await act(async () => undefined);
    expect(gig.getByTestId('kept-money').textContent).toContain(`The client had paid $${all}.`);
    gig.unmount();
  } else if (r.payment_status === 'paid') {
    const fee = Number(r.fee);
    expect(await receipt()).toEqual({ 'Agreed total': fee, Paid: all, 'Balance due': fee - all });
  } else if (r.payment_status === 'partial') {
    const ui = await openSheet();
    const asked = Math.max(0, Number(r.fee) - came[0]);
    expect(dollars(ui.text())[0]).toBe(asked);
    if (came[0]) expect(ui.text()).toContain(`Deposit received−$${came[0]}`);
    ui.unmount();
  }
  // 342 has no say on a gig called off: the page keeps the deposit asked (its reminders have stopped).
  expect(await clientReads()).toBe((off ? db.deposit : came[0]) || null);
};
/** A price saved on any screen, with the question's host open as in the app. */
const price = async (fee: number) => {
  db.row = { ...trigger(db.row, { fee }), updated_at: `v${++db.notes}` };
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

/** The change itself has arrived: what is written after it can be lost. */
const moved = async (from: Row) => {
  for (let i = 0; db.row === from; i++) {
    if (i > 5000) throw new Error('The change never arrived');
    await Promise.resolve();
  }
};

const doors: Record<string, (paid: boolean) => Promise<{ error: unknown }>> = {
  'the gig': (paid) => setGigPaid('g1', paid),
  'the balance': (paid) => keepSaid(['g1'], paid ? 'paid' : 'notPaid', () => markQuoteBalancePaid('q1', paid)),
  'a residency month': (paid) => markNightsPaid(['g1'], paid, TODAY),
};

beforeEach(() => {
  localStorage.clear();
  setActiveCurrency('USD', 'b1', true);
  Object.assign(db, { lose: 0, stuck: false, silent: false, read: null, deposit: 800, link: { quote_id: 'q1', token: 'a'.repeat(64), lang: 'en', status: 'accepted', version: 1, accepted_name: 'Jordan Lee', accepted_version: 1, balance: null } });
  db.row = { status: 'confirmed', currency: 'USD', fee: 1000, payment_status: 'partial', deposit_paid: true, deposit_amount: 800, paid_amount: null, paid_later_amount: null, paid_later_on: null, kept_amount: null, paid_on: null, internal_notes: null, updated_at: 'v0' };
  askBalance(1000, 800);
  openHost();
});
afterEach(cleanup);

describe.each(Object.entries(doors))('one gig through %s', (_, mark) => {
  it('a deposit, the price down, an answer, up, down, the balance in, not paid after all, called off', async () => {
    await says(800);
    await price(500);
    expect(asks()).toBe('$800 was marked as paid, the price is now $500.');
    await answer(500);
    await says(500);
    // The same price saved again, up, and up again.
    for (const fee of [500, 550, 1200]) {
      await price(fee);
      await says(500);
    }
    askBalance(1200, 500);
    // The $700 came in, not after all, and in again.
    for (let i = 0; i < 2; i++) {
      expect((await mark(true)).error).toBeNull();
      await says(500, 700);
      expect((await mark(false)).error).toBeNull();
      await says(500);
    }
    expect((await mark(true)).error).toBeNull();
    // $600 of it was given back: off what came last.
    await price(600);
    await answer(600);
    await says(500, 100);
    expect((await mark(false)).error).toBeNull();
    await says(500);
    expect(await changeGigStatus('g1', 'cancelled')).toBe('done');
    await says(500);
    expect(await changeGigStatus('g1', 'confirmed')).toBe('done');
    await says(500);
  });

  it('nothing had come in of it: the same', async () => {
    await price(500);
    await answer(0);
    await says(0);
    await mark(true);
    await says(0, 500);
    await mark(false);
    await says(0);
  });

  it('nobody has said anything: nothing is said for them', async () => {
    await mark(true);
    await says(800, 200);
    await mark(false);
    expect(db.row.kept_amount).toBeNull();
    await says(800);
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
    askBalance(1200, 500);
    // The change arrives, the two tries after it don't.
    const at = db.row;
    for (const paid of [true, false]) {
      const real = db.row;
      const change = mark(paid);
      // Lost from the write after the change on.
      await moved(real);
      db.lose = 2;
      await change;
      expect(db.lose).toBe(0);
      expect(db.row.kept_amount).toBeNull();
      await settleOwed();
      if (paid) await says(500, 700);
      else await says(500);
    }
    db.row = at;
    db.silent = true;
    expect((await mark(true)).error).toBeTruthy();
    expect(db.row.payment_status).toBe('paid');
    await settleOwed();
    await says(500, 700);
    expect(localStorage.getItem('bw-money-owed')).toBeNull();
  });
});

it('an answer over the price: 600 of $800 at $500, at $550, at $480 and at $1,200, asked again with what was answered', async () => {
  await price(500);
  await answer(600);
  expect(db.row.kept_amount).toBe(600);
  await price(550);
  expect(db.row.kept_amount).toBe(600);
  expect(await clientReads()).toBe(600);
  // Said at $500: over that it was answered already, under it is a new question.
  await price(480);
  expect(asks()).toBe('The client had paid $600, the price is now $480.');
  expect(db.row.kept_amount).toBe(600);
  await price(1200);
  await says(600);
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
  await says(500);
  await off.undo!();
  expect({ ...db.row, updated_at: undefined }).toEqual({ ...before, updated_at: undefined });
  await says(500, 400);
});

it('its price to be decided again: not a question about $0, and what had come in of the deposit stays said', async () => {
  const toDecide = () => sendFeeSave('g1', newFeeSave({ members: [] }), { fee: 0, payment_status: 'tbd' });
  await price(500);
  await answer(500);
  await price(1200);
  askBalance(1200, 500);
  await setGigPaid('g1', true);
  await says(500, 700);
  cleanup();
  openHost();
  expect(await toDecide()).toEqual({ kind: 'saved' });
  await price(0);
  expect(asks()).toBeNull();
  await says(500);
  // The save arrives and its answer is lost: sent again from the queue, the answer is still there.
  db.row = trigger(db.row, { fee: 1200, payment_status: 'partial' });
  await setGigPaid('g1', true);
  db.silent = true;
  expect((await toDecide()).kind).toBe('noAnswer');
  expect(await toDecide()).toEqual({ kind: 'saved' });
  await says(500);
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
  await says(500);
});

it('called off with no signal for the second write, or another admin answering meanwhile: never $800 in silence', async () => {
  await price(500);
  await answer(500);
  const real = db.row;
  const off = changeGigStatus('g1', 'cancelled');
  await moved(real);
  db.lose = 2;
  expect(await off).toBe('done');
  const waiting = db.row;
  await settleOwed();
  await says(500);
  // Somebody said how much was kept before this device was back.
  localStorage.setItem('bw-money-owed', JSON.stringify([{ eventId: 'g1', values: { kept_amount: 500 }, still: { deposit_paid: true, kept_amount: null }, paid: false, as: { kept_amount: 500 }, at: Date.now() }]));
  db.row = { ...trigger(waiting, { kept_amount: 200 }), updated_at: 'theirs' };
  await settleOwed();
  expect(db.row.kept_amount).toBe(200);
  expect(localStorage.getItem('bw-money-owed')).toBeNull();
});

describe('called off with $500 of a deposit of $800', () => {
  const kept = () => render(<KeptMoney eventId="g1" client={{ ...paidGigOf(db.row, db.deposit), cancelled: db.row.status === 'cancelled' }} quoteId="q1" money={(n) => `$${n}`} />);
  const words = async () => {
    const ui = kept();
    await act(async () => undefined);
    const text = ui.getByTestId('kept-money').textContent;
    ui.unmount();
    return text;
  };
  beforeEach(async () => {
    await price(500);
    await answer(500);
    await price(1000);
    expect(await changeGigStatus('g1', 'cancelled')).toBe('done');
  });

  it('$500 had come in and nobody said how much was kept: the sheet asks up to $500, also to change it later', async () => {
    expect(await words()).toBe('The client had paid $500. How much did you keep? Not answered yet.Say how much');
    for (const [open, amount] of [['Say how much', 200], ['Change', 500]] as const) {
      const ui = kept();
      await act(async () => undefined);
      fireEvent.click(ui.getByRole('button', { name: open }));
      const ask = screen.getByRole('dialog', { name: 'How much did you keep?' });
      expect(within(ask).getByRole('radio', { name: /All of it/ }).textContent).toContain('$500');
      fireEvent.click(within(ask).getByRole('radio', { name: /Another amount/ }));
      const save = within(ask).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
      fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: '501' } });
      expect(save.disabled).toBe(true);
      fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: String(amount) } });
      fireEvent.click(save);
      await waitFor(() => expect(db.row.kept_amount).toBe(amount));
      await act(async () => undefined);
      ui.unmount();
      expect(await words()).toBe(`The client had paid $500. You kept $${amount}.Change`);
    }
  });

  it('put back, and called off again: what the band has is what counts, and it is asked again', async () => {
    await says(500);
    expect((await setKept('g1', 200)).error).toBeNull();
    expect(await changeGigStatus('g1', 'confirmed')).toBe('done');
    await says(200);
    expect(await changeGigStatus('g1', 'cancelled')).toBe('done');
    expect(await words()).toBe('The client had paid $200. How much did you keep? Not answered yet.Say how much');
  });

  it('all $800 had come in: nothing is written, and nothing is said for them', async () => {
    expect(await changeGigStatus('g1', 'confirmed')).toBe('done');
    db.row = { ...trigger(db.row, { kept_amount: null }), updated_at: 'v-all' };
    expect(await changeGigStatus('g1', 'cancelled')).toBe('done');
    expect([db.row.kept_amount, cameInOf(db.row.internal_notes)]).toEqual([null, null]);
    expect(await words()).toBe('The client had paid $800. How much did you keep? Not answered yet.Say how much');
  });
});

describe('the receipt says what the client paid', () => {
  /** The balance marked as received, on the sheet itself. */
  const receive = async (total: number) => {
    const ui = await openSheet(total);
    fireEvent.click(within(ui.dialog).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() => expect(db.row.payment_status).toBe('paid'));
    await waitFor(() => expect(owedCount()).toBe(0));
    await act(async () => undefined);
    return ui;
  };
  const deposit = async (amount: number, fee: number | null) => {
    db.deposit = amount;
    db.row = { ...db.row, fee, deposit_amount: amount };
    askBalance(1000, amount);
  };

  it('a quote of $1,000 on a gig of $800: $300 and then the $700 asked are $1,000, and the difference is asked about', async () => {
    await deposit(300, 800);
    const ui = await receive(1000);
    expect(db.row.paid_amount).toBe(1000);
    await waitFor(() => expect(within(ui.dialog).getByTestId('balance-gap').textContent).toContain('$1,000 was marked as paid, the price is now $800.'));
    ui.unmount();
    expect(await receipt(1000)).toEqual({ 'Agreed total': 1000, Paid: 1000, 'Balance due': 0 });
    await answer(1000);
    expect(await receipt(1000)).toEqual({ 'Agreed total': 1000, Paid: 1000, 'Balance due': 0 });
    // Only $800 of it, says the admin: that is the price.
    await answer(800);
    expect(await receipt(1000)).toEqual({ 'Agreed total': 800, Paid: 800, 'Balance due': 0 });
  });

  it('marked by 1.1.0, which records the price: never a receipt for less than the client paid, it is asked once', async () => {
    for (const [said, now] of [[1000, 1000], [800, 800]] as const) {
      db.row = { ...db.row, payment_status: 'partial', paid_amount: null, kept_amount: null, internal_notes: null };
      await deposit(300, 800);
      db.row = { ...trigger(db.row, { payment_status: 'paid' }), updated_at: `v${++db.notes}` };
      db.link = { ...db.link, balance_paid_at: '2027-02-01T15:00:00Z' };
      expect(db.row.paid_amount).toBe(800);
      expect(await receipt(1000)).toBe('Say how much the client paid first: the receipt says it too.');
      const ui = await openSheet(1000);
      expect(within(ui.dialog).getByTestId('balance-gap').textContent).toContain('$1,000 was marked as paid, the price is now $800.');
      fireEvent.click(within(ui.dialog).getByRole('button', { name: 'Say how much was paid' }));
      const ask = await screen.findByRole('dialog', { name: 'How much did the client pay?' });
      fireEvent.click(within(ask).getByRole('radio', { name: said === 800 ? /Its price now/ : /What was marked as paid/ }));
      fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(db.row.paid_amount).toBe(said));
      ui.unmount();
      expect(await receipt(1000)).toEqual({ 'Agreed total': now, Paid: now, 'Balance due': 0 });
      const again = await openSheet(1000);
      if (said === 800) expect(within(again.dialog).queryByTestId('balance-gap')).toBeNull();
      expect(asks()).toBeNull();
      again.unmount();
    }
  });

  it('no balance was sent, and the money came another way: the gig’s own price, also when it was lowered', async () => {
    db.deposit = 0;
    db.row = { ...db.row, fee: 800, deposit_paid: false, deposit_amount: null };
    db.link = { ...db.link, balance_sent: null, balance_sent_at: null };
    (await receive(1000)).unmount();
    expect(db.row.paid_amount).toBe(800);
  });

  it('a reason for the price, saved from a screen opened before: what was said of the money stays', async () => {
    await price(500);
    await answer(500);
    const { noteStillToCollect } = await import('@/lib/services/gigPayment');
    const told = vi.fn();
    window.addEventListener(GIG_PAID_CHANGED, told);
    await noteStillToCollect('g1', 600);
    window.removeEventListener(GIG_PAID_CHANGED, told);
    expect(told).toHaveBeenCalledTimes(1);
    const lines = db.row.internal_notes as string;
    const sent = vi.spyOn(supabase, 'rpc');
    expect((await sendFeeSave('g1', newFeeSave({ members: [] }), { fee: 700, internal_notes: 'Fee vs quote: Cash discount' })).kind).toBe('saved');
    const saved = (sent.mock.calls.find(([fn]) => fn === 'bw_save_event_fees')![1] as { p_save: Row }).p_save;
    sent.mockRestore();
    expect(saved.internal_notes).toBe(`${lines}\nFee vs quote: Cash discount`);
  });

  it('a gig with no price, or one on record as nothing: the balance’s own figures', async () => {
    for (const fee of [null, 0]) {
      db.row = { ...db.row, payment_status: 'partial', paid_amount: null, kept_amount: null };
      await deposit(300, fee);
      // A deposit over a price of nothing is asked about before anything else.
      await answer(300);
      (await receive(1000)).unmount();
      expect(await receipt(1000)).toEqual({ 'Agreed total': 1000, Paid: 1000, 'Balance due': 0 });
      // As a 1.1.0 app leaves it: paid, and no amount.
      db.row = { ...db.row, paid_amount: null };
      expect(await receipt(1000)).toEqual({ 'Agreed total': 1000, Paid: 1000, 'Balance due': 0 });
    }
  });

  it('called off: all of it kept, or not said, is a receipt; money given back is none, and it says why', async () => {
    (await receive(1000)).unmount();
    expect(await changeGigStatus('g1', 'cancelled')).toBe('done');
    expect(await receipt(1000)).toEqual({ 'Agreed total': 1000, Paid: 1000, 'Balance due': 0 });
    for (const back of [0, 400]) {
      expect((await setKept('g1', back)).error).toBeNull();
      expect(await receipt(1000)).toBe('The gig was canceled and the client got money back, so there’s no receipt.');
    }
  });

  it('another currency: paid in full is a receipt, less is none, and it says why', async () => {
    db.row = { ...db.row, currency: 'EUR', fee: 900, deposit_paid: false, deposit_amount: null };
    askBalance(1000, 0);
    (await receive(1000)).unmount();
    // What the balance asked is in dollars: the gig keeps its own price.
    expect(db.row.paid_amount).toBe(900);
    expect(await receipt(1000)).toEqual({ 'Agreed total': 1000, Paid: 1000, 'Balance due': 0 });
    await answer(600);
    expect(await receipt(1000)).toBe('The gig and this balance are in different currencies, so a receipt can’t say how much was paid.');
  });
});

describe('what waits for a signal', () => {
  const offWithNoSignal = async () => {
    await price(500);
    await answer(500);
    await price(1000);
    const real = db.row;
    const off = changeGigStatus('g1', 'cancelled');
    await moved(real);
    db.lose = 2;
    expect(await off).toBe('done');
  };

  it('it is counted, and goes when the app comes back to the front', async () => {
    await offWithNoSignal();
    expect(owedCount()).toBe(1);
    // A client's page read before is closed: it asks for nothing.
    expect(await clientReads()).toBe(800);
    const asked = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', asked);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      for (let i = 0; i < 20; i++) await Promise.resolve();
    });
    await waitFor(() => expect(owedCount()).toBe(0));
    expect(asked).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    await says(500);
  });

  it('it goes when the balance opens', async () => {
    await price(500);
    await answer(500);
    await price(1000);
    const real = db.row;
    const paid = setGigPaid('g1', true);
    await moved(real);
    db.lose = 2;
    await paid;
    expect(owedCount()).toBe(1);
    (await openSheet()).unmount();
    expect(owedCount()).toBe(0);
    await says(500, 500);
  });

  it('writes keep failing while the gig can be read, through every door after it: the $500 is still there', async () => {
    await offWithNoSignal();
    db.stuck = true;
    expect(await changeGigStatus('g1', 'confirmed')).toBe('done');
    for (const next of [() => setGigPaid('g1', true), () => setGigPaid('g1', false), () => setGigPaid('g1', true)]) {
      expect((await next()).error).toBeNull();
      expect(owedCount()).toBe(1);
    }
    db.stuck = false;
    await settleOwed();
    expect(owedCount()).toBe(0);
    await says(500, 500);
  });

  it('what came in when it was marked paid keeps that day, whenever it is written', async () => {
    await price(500);
    await answer(500);
    await price(1200);
    const real = db.row;
    const paid = setGigPaid('g1', true);
    await moved(real);
    db.lose = 2;
    await paid;
    db.row = { ...db.row, paid_on: '2027-01-28' };
    await settleOwed();
    expect(db.row).toMatchObject({ paid_later_amount: 700, paid_later_on: '2027-01-28' });
  });

  it('another admin answers between the read and the write: theirs stays', async () => {
    await offWithNoSignal();
    db.read = () => {
      db.row = { ...trigger(db.row, { kept_amount: 200 }), updated_at: 'theirs' };
    };
    await settleOwed();
    expect([db.row.kept_amount, owedCount()]).toEqual([200, 0]);
  });
});

it('nobody answered, and the price went under the deposit after it was paid: not paid any more writes no answer', async () => {
  await setGigPaid('g1', true);
  await price(500);
  db.row = { ...trigger(db.row, { paid_later_amount: 200 }), updated_at: 'later' };
  expect((await setGigPaid('g1', false)).error).toBeNull();
  expect(db.row.kept_amount).toBeNull();
});

it('"the client paid $1,100" at $1,000 is not asked again at that price on another phone; a lower price is a new question', async () => {
  await setGigPaid('g1', true);
  await answer(1100);
  // Another phone, or the app installed again.
  const elsewhere = () => {
    cleanup();
    localStorage.clear();
    openHost();
  };
  for (const [fee, asked] of [[1000, null], [1050, null], [900, 'The client had paid $1,100, the price is now $900.']] as const) {
    elsewhere();
    await price(fee);
    expect(asks()).toBe(asked);
  }
});
