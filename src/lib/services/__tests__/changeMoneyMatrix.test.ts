/**
 * An accepted quote is changed: up, down, only its day. Nothing in, the deposit in, the deposit and another payment,
 * paid in full. Before the answer, yes, no, "Already agreed". Every paper, message and screen that says a sum says the same
 * one. The state comes from the demo, which has the server's rules (supabase/tests/change_accepted_quote checks those).
 * Before: "Other payments" went with the balance on a yes, and the client was asked for them twice; the email of a change
 * took the balance of the old total off the new one. Made-up client, New York.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ gig: vi.fn(), state: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));
vi.mock('../quoteLinks', async (orig) => ({ ...(await orig<typeof import('../quoteLinks')>()), getBalanceGig: h.gig, getQuoteLinkState: h.state }));

import { shareMoneyLines } from '@/app/components/quotes/QuoteShareModal.parts';
import type { Quote } from '@/app/data/quotes';
import { demoGigDayMoved, demoOtherOn, demoPageOut, demoQuoteChangeRpc } from '@/lib/demo/demoQuoteChange';
import type { Row } from '@/lib/demo/seed';
import { moneyOverview, parseOverviewRows, receivedInYear } from '@/lib/moneyOverview';
import { cameInSoFar, depositToCount, paidGigOf } from '@/lib/paidAmount';
import { pastYearMoney } from '@/lib/pastPayment';
import { balanceClientHas, planBalance, previousOtherReceived } from '@/lib/quoteBalance';
import { quoteMoneyIn } from '@/lib/quoteMoneyIn';
import { quoteTurn, signalsOf } from '@/lib/quoteTurn';
import { withMoneyNow } from '@/quote/moneyNow';
import type { QuoteLinkView } from '@/quote/types';
import { paidAndLeft } from '../../../../supabase/functions/_shared/quote-money';
import { quoteEmailAbout, quoteEmailVars } from '../../../../supabase/functions/_shared/quote-email-strings';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import { acceptedMessage, changeMessage } from '../clientMessage';
import { generateQuotePdf } from '../quotePdf';
import { recordPdfText } from './pdfText';

const pdf = recordPdfText();
const TODAY = '2026-12-28';
const page = (total: number, date = '2027-06-12') => ({ total, totalLabel: `$${total.toLocaleString('en-US')}`, subtotal: total, net: total, vat: 0, discount: 0, currency: 'USD', date, deposit: { percent: 30, amount: (total * 30) / 100 } });
const FIRST = page(4700);
const CHANGES = { up: page(5200), down: page(4200), 'the day only': page(4700, '2027-06-19') };
const DEPOSIT = 1410;
const sent = { v: 1, currency: 'USD', total: 4700, received: [{ label: 'Deposit received', amount: DEPOSIT }, { label: 'Already paid', amount: 500 }], other: 500, amount: 2790, amountLabel: '$2,790', dueDate: '2027-06-01', reference: 'Q-1', bank: null, stripeUrl: null, cash: 'Cash', note: null };
const dep = { gig: { deposit_paid: true, deposit_amount: DEPOSIT, payment_status: 'partial' }, link: { deposit_received_amount: DEPOSIT, deposit_received_currency: 'USD' } };
const MONEY: Record<string, { paid: number; gig?: Row; link?: Row }> = {
  nothing: { paid: 0 },
  'the deposit': { paid: DEPOSIT, ...dep },
  'the deposit and $500, the balance asked': { paid: DEPOSIT + 500, gig: dep.gig, link: { ...dep.link, balance: sent, balance_sent: sent, balance_sent_at: '2026-12-20T15:00:00Z', balance_version: 1 } },
  'only $500, the balance asked': { paid: 500, link: { balance: sent, balance_sent: { ...sent, received: [sent.received[1]], amount: 4200 }, balance_sent_at: '2026-12-20T15:00:00Z', balance_version: 1 } },
  'all of it': { paid: 4700, gig: { ...dep.gig, payment_status: 'paid', paid_amount: 4700 }, link: { ...dep.link, balance: sent, balance_sent: sent, balance_sent_at: '2026-12-20T15:00:00Z', balance_paid_at: '2026-12-26T15:00:00Z' } },
};
const ANSWERS = ['no answer yet', 'yes', 'no', 'already agreed'] as const;

function world(change: keyof typeof CHANGES, money: string, answer: (typeof ANSWERS)[number], due?: string, own: { before?: string[]; asked?: string; after?: string[] } = {}) {
  const m = MONEY[money];
  const db: Record<string, Row[]> = {
    quotes: [{ id: 'q1', band_id: 'b1', status: 'accepted', total: 4700, base_fee: 4700, currency: 'USD', event_date: '2027-06-12', converted_to_event_id: 'e1', client_name: 'Nora Patel', updated_at: '2026-12-20T15:00:00Z' }],
    quote_links: [{ id: 'l1', quote_id: 'q1', token: 'tok', status: 'accepted', version: 1, accepted_version: 1, snapshot: FIRST, accepted_snapshot: FIRST, balance_sent: null, balance_sent_at: null, balance_paid_at: null, deposit_received_amount: null, ...structuredClone(m.link ?? {}) }],
    quote_activity: [],
    events: [{ id: 'e1', band_id: 'b1', quote_id: 'q1', status: 'confirmed', currency: 'USD', event_type: 'gig', event_date: '2027-06-12', fee: 4700, deposit_paid: false, deposit_amount: DEPOSIT, payment_status: 'pending', paid_amount: null, kept_amount: null, ...m.gig }],
  };
  if (due) for (const k of ['balance', 'balance_sent']) db.quote_links[0][k] = { ...db.quote_links[0][k], dueDate: due };
  // The gig moved from its own page; `asked`: a balance sent then, with that day.
  const moved = (days: string[] = []) => {
    for (const event_date of days) {
      const was = { ...db.events[0] };
      Object.assign(db.events[0], { event_date });
      demoGigDayMoved((t) => db[t] ?? [], was, db.events[0]);
    }
  };
  moved(own.before);
  if (own.asked) for (const k of ['balance', 'balance_sent']) db.quote_links[0][k] = { ...sent, ...MONEY[money].link?.[k], dueDate: own.asked };
  let n = 0;
  const ctx = {
    table: (t: string) => (db[t] ??= []), persist: () => {}, uuid: () => `id${++n}`, uid: 'me', isAdmin: () => true, paid: () => {},
    publish: (a: Row) => Object.assign(db.quote_links[0], { snapshot: a.p_snapshot, version: db.quote_links[0].version + 1 }),
  };
  const next = CHANGES[change];
  const patch = next.date === FIRST.date ? { base_fee: next.total } : { event_date: next.date };
  const asked = demoQuoteChangeRpc('bw_quote_change_ask', { p_quote_id: 'q1', p_patch: patch, p_lineup: null, p_snapshot: next, p_lang: 'en', p_current: FIRST, p_said: answer === 'already agreed', p_read_at: null }, ctx);
  if (!asked.error && (answer === 'yes' || answer === 'no')) demoQuoteChangeRpc('bw_quote_change_respond', { p_token: 'tok', p_action: answer === 'yes' ? 'accept' : 'decline', p_name: 'Nora Patel', p_version: 2 }, ctx);
  moved(own.after);
  return { refused: asked.error?.code ?? null, quote: db.quotes[0], link: db.quote_links[0], gig: db.events[0] };
}
/** bw_quote_link_view (187, 344, 352). */
function viewOf({ link, gig }: { link: Row; gig: Row }): QuoteLinkView {
  const shown = !!link.balance_sent && !!link.balance_sent_at;
  return {
    status: link.status, quote: link.status === 'accepted' ? link.accepted_snapshot : link.snapshot, balance: shown ? link.balance_sent : null, balance_paid: shown && (!!link.balance_paid_at || gig.payment_status === 'paid'),
    other_paid: shown ? null : link.balance_sent?.other || null, deposit_paid: gig.deposit_paid, deposit_paid_amount: link.deposit_received_amount, accepted_by_band: null, deposit_paid_currency: link.deposit_received_currency ?? null,
    gig_paid: gig.payment_status === 'paid' ? 'full' : null, called_off: false, change: link.change?.status === 'asked' ? { status: 'asked', version: 2, at: '', quote: link.change.snapshot, gig_date: gig.event_date } : null,
  } as unknown as QuoteLinkView;
}
/** bw_money_overview (212, 338, 352). The deposit came on the 10th, the balance that says the rest was asked on the 20th. */
function overviewOf({ link, gig }: { link: Row; gig: Row }) {
  const was = balanceClientHas(link as never);
  return parseOverviewRows({
    gigs: [{
      ...gig, title: 'Patel wedding', client_name: 'Nora Patel', deposit_received_amount: link.deposit_received_amount, deposit_paid_on: gig.deposit_paid ? '2026-12-10' : null, paid_on: gig.payment_status === 'paid' ? '2026-12-26' : null,
      balance: was ? { amount: was.amount, due_date: was.dueDate, sent_at: link.balance_sent_at, other: was.other, other_on: demoOtherOn(link, ASKED), paid_at: link.balance_paid_at } : null,
    }],
    payouts: [], deputies: [], expenses: [],
  });
}
const ASKED = [{ quote_id: 'q1', kind: 'balance_requested', created_at: '2026-12-20T15:00:00Z' }];
/** The gig's own money, Past events and Money in say the same: what came in, and what is left. */
function oneMoney(w: { link: Row; gig: Row }, total: number, paid: number) {
  const came = receivedInYear(overviewOf(w), '2026', 'USD');
  expect(came).toEqual(paid ? { USD: paid } : {});
  const other = previousOtherReceived(balanceClientHas(w.link as never));
  const past = pastYearMoney(
    [{ eventId: 'e1', band_id: 'b1', status: 'COMPLETED', date: w.gig.event_date, price: String(w.gig.fee), paymentStatus: w.gig.payment_status, paidAmount: w.gig.paid_amount, depositPaid: w.gig.deposit_paid, depositAmount: w.gig.deposit_amount, depositReceivedAmount: w.link.deposit_received_amount, otherReceivedAmount: other } as never],
    { year: '2027', manages: () => true, ownFee: {}, ownPaid: {}, clientReceived: { b1: came }, mainCurrency: 'USD' },
  );
  expect([past.received, past.toCollect]).toEqual([paid, total - paid]);
  expect(cameInSoFar({ ...paidGigOf(w.gig, w.link.deposit_received_amount), other })).toBe(paid);
}
const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const tr = (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k]));
const settings: BandPricingSettings = { ...DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', default_vat_rate: 0 };

beforeEach(() => vi.clearAllMocks());

describe.each(Object.keys(CHANGES) as (keyof typeof CHANGES)[])('the change: %s', (change) => {
  describe.each(Object.keys(MONEY))('in: %s', (came) => {
    it.each(ANSWERS)('%s', async (answer) => {
      const w = world(change, came, answer);
      const { paid } = MONEY[came];
      const price = change !== 'the day only';
      if (came === 'all of it' && price) {
        expect(w.refused).toBe('BWQ35');
        expect(w.link.balance_sent).toEqual(sent);
        return;
      }
      expect(w.refused).toBeNull();
      const took = answer === 'yes' || answer === 'already agreed';
      const waits = answer === 'no answer yet';
      /** What the quote says now, and what it would say with the change they are asked about. */
      const now = took ? CHANGES[change] : FIRST;
      const then = CHANGES[change];
      const balanceAsked = !!MONEY[came].link?.balance_sent_at && !(took && price);
      const all = came === 'all of it';
      const v = viewOf(w);

      // Their page, and the change on it.
      const seen = paidAndLeft(withMoneyNow(v, 'Deposit received'));
      expect(seen).toMatchObject({ total: now.total, paid, left: now.total - paid, dueDate: balanceAsked ? '2027-06-01' : null });
      if (waits) expect(paidAndLeft(v, { change: true })).toMatchObject({ total: then.total, paid, left: then.total - paid, dueDate: balanceAsked && !price ? '2027-06-01' : null });

      // The email: of the change while they are asked about it, else of what they accepted.
      const mail = waits ? then : now;
      const about = quoteEmailAbout('updated', true, w.link.snapshot, v);
      expect(about).toMatchObject({ kind: waits ? 'change' : 'accepted', snapshot: { total: mail.total } });
      if (!paid) expect(about.moneyIn).toBeNull();
      else expect(about.moneyIn).toMatchObject({ total: mail.total, paid, left: mail.total - paid });
      const text = JSON.stringify(quoteEmailVars({
        kind: about.kind, lang: 'en', band: 'Velvet Static', ref: 'Q-1', event: 'Patel wedding', date: mail.date, total: money(mail.total), clientName: 'Nora', to: 'nora@example.com', url: 'https://example.com', pdfAttached: true,
        deposit: about.moneyIn ? '' : money(mail.deposit.amount), moneyIn: about.moneyIn === 'unsaid' ? null : about.moneyIn, agreed: money(FIRST.total),
      }));
      expect(text).toContain(paid ? `Balance ${money(mail.total - paid)}` : `Deposit ${money(mail.deposit.amount)}`);
      if (paid) expect(text).toContain(`Paid ${money(paid)} of ${money(mail.total)}`);
      expect(text).not.toMatch(/After you accept|accept it, decline it/);
      expect(text.includes(`stays as you accepted it: ${money(FIRST.total)}`)).toBe(waits);

      // The PDF and the share message, of the quote and of the change.
      const rows = { gig: w.gig, link: { ...w.link, responded_at: '2026-12-21T15:00:00Z' } };
      for (const [p, asking] of [[now, false], ...(waits ? [[then, true]] : [])] as [typeof now, boolean][]) {
        const left = p.total - paid;
        const due = balanceAsked && (!asking || !price);
        const m = quoteMoneyIn(p.total, 'USD', p.deposit.amount, rows.gig, rows.link as never, asking);
        expect(m).toMatchObject({ state: all ? 'paid' : paid ? 'part' : 'open', left, dueDate: due ? '2027-06-01' : null });
        const lines = shareMoneyLines(tr as never, p.deposit, m, money, (d) => d).filter(Boolean).join('\n');
        if (all) expect(lines).toBe('• Paid in full');
        else if (paid) {
          expect(lines).toContain(`• Balance ${money(left)}`);
          expect(lines).not.toContain('Booking Deposit');
          if (came.includes('$500')) expect(lines).toContain('• Already paid: $500');
        } else expect(lines).toBe(`• Booking Deposit (30%): ${money(p.deposit.amount)}`);

        h.gig.mockResolvedValue({ data: rows.gig, error: null });
        h.state.mockResolvedValue({ data: { link: rows.link, activity: [] }, error: null });
        await generateQuotePdf({ id: 'q1', status: 'ACCEPTED', quoteNumber: 'Q-1', clientName: 'Nora Patel', eventName: 'Patel wedding', eventDate: p.date, createdAt: '2026-12-20T15:00:00Z', validityDays: 30, currency: 'USD', baseFee: p.total, subtotal: p.total, vatExempt: true, depositPercentage: 30 } as Partial<Quote>, 'Velvet Static', settings, 'en', { asking });
        const t = pdf.texts();
        const steps = t.slice(t.lastIndexOf('Payment plan'));
        expect(steps).toContain(asking ? 'Accept' : 'Accepted');
        expect(steps).not.toContain(asking ? 'Accepted' : 'Accept');
        expect(steps).toContain(all ? 'Paid in full' : `Balance ${money(paid ? left : p.total - p.deposit.amount)}`);
        expect(steps.includes(`Deposit ${money(p.deposit.amount)}`)).toBe(!paid);
      }

      // The message that goes with their link (Copy message, WhatsApp, a text, the mail app).
      const who = { clientName: 'Nora Patel', eventName: 'Patel wedding' };
      const words = waits
        ? await changeMessage(who, { ...w.link, lang: 'en' } as never, { bandName: 'Velvet Static' })
        : acceptedMessage(who, w.link as never, now as never, rows as never, 'en', { bandName: 'Velvet Static' });
      expect(words).not.toMatch(/accept it, decline it|sent you a quote|updated your quote|undefined|NaN/);
      expect(words).toContain(waits
        ? `${price ? 'With the change the total is' : 'The total stays'} ${money(then.total)}.`
        : `accepted for "Patel wedding" · ${now.date === FIRST.date ? 'June 12' : 'June 19'}, 2027: ${money(now.total)}.`);
      expect(words.includes('Say yes or no here:')).toBe(waits);
      const left = mail.total - paid;
      if (waits) expect(words).toContain(!paid ? 'Until you say yes' : left ? `You already paid ${money(paid)}. With the change, ${money(left)} is left to pay.` : 'With the change, nothing is left to pay.');
      else {
        expect(words.includes('It’s paid in full. Thank you!')).toBe(all);
        expect(words.includes(`You already paid ${money(paid)}. The balance is ${money(left)}${balanceAsked ? ', due by June 1, 2027' : ''}.`)).toBe(!!paid && !all);
        expect(words.includes(`The deposit that confirms the date is ${money(now.deposit.amount)}.`)).toBe(!paid);
      }

      // The balance sheet starts from what came in, whatever was said yes to since.
      const was = balanceClientHas(w.link as never);
      const typed = previousOtherReceived(was);
      const plan = planBalance({
        total: now.total, currency: 'USD', deposit: depositToCount(DEPOSIT, w.gig), depositReceived: !!w.gig.deposit_paid, otherReceived: typed, quoteAccepted: true,
        gig: { status: w.gig.status, currency: 'USD', fee: w.gig.fee, paymentStatus: w.gig.payment_status, date: w.gig.event_date }, setup: { bank: true, stripe: false }, ways: ['cash'],
        previous: was ? { amount: was.amount, dueDate: was.dueDate, ways: ['cash'], sentAt: w.link.balance_sent_at } : null, paidAt: w.link.balance_paid_at, dueDate: '2027-06-01', today: TODAY,
      });
      expect(typed).toBe(came.includes('$500') || all ? 500 : 0);
      if (!all) expect(plan).toMatchObject({ due: now.total - paid, mode: balanceAsked ? 'remind' : 'send' });
      else expect(plan.mode).toBe('paid');

      // The quotes' list and Home.
      const turn = quoteTurn({ status: 'ACCEPTED', eventDate: w.quote.event_date, depositRequired: true, depositPercentage: 30 } as never, signalsOf(w.link as never, [], w.gig, { ...w.gig, deposit_received: w.link.deposit_received_amount }), TODAY);
      const again = took && price && came.includes('$500');
      expect(turn).toEqual(
        all ? { group: 'booked', state: 'paid', step: null }
        : waits ? { group: 'waiting', state: 'change_asked', step: null }
        : again ? { group: 'turn', state: 'balance_again', step: 'balance' }
        : balanceAsked ? { group: 'waiting', state: 'balance_asked', step: 'balance' }
        : paid ? { group: 'booked', state: 'deposit_received', step: null }
        : { group: 'waiting', state: 'deposit_due', step: 'deposit' },
      );

      // The gig's money: what this client still owes.
      const o = moneyOverview(overviewOf(w), { year: 2027, today: TODAY, currency: 'USD' });
      expect(w.gig.fee).toBe(now.total);
      expect(o.totals).toMatchObject({ booked: now.total, collected: paid, toCollect: now.total - paid });
      expect(o.owing.map((c) => [c.due, c.asked])).toEqual(all ? [] : [[now.total - paid, balanceAsked]]);
      oneMoney(w, now.total, paid);
    });
  });
});

// 4-V, V1: the gig went from April 17 to 24 and the client was asked for the balance by the 17th.
describe('the day to pay the balance by, when only the day changes (June 12 to 19)', () => {
  const ASKED_IN = ['the deposit and $500, the balance asked', 'only $500, the balance asked', 'all of it'];
  const DAYS: [string, string, string][] = [
    ['the gig’s own day', '2027-06-12', '2027-06-19'],
    ['7 days after', '2027-06-19', '2027-06-26'],
    ['14 days after', '2027-06-26', '2027-07-03'],
    ['picked by hand', '2027-06-05', '2027-06-05'],
  ];
  describe.each(ASKED_IN)('in: %s', (came) => {
    describe.each(DAYS)('asked by %s', (_n, was, then) => {
      it.each(ANSWERS)('%s', async (answer) => {
        const w = world('the day only', came, answer, was);
        const all = came === 'all of it';
        const took = answer === 'yes' || answer === 'already agreed';
        const waits = answer === 'no answer yet';
        // A balance already paid is never touched.
        const now = took && !all ? then : was;
        expect([w.gig.event_date, w.link.balance.dueDate, w.link.balance_sent.dueDate]).toEqual([took ? '2027-06-19' : '2027-06-12', now, now]);
        const v = viewOf(w);
        expect(paidAndLeft(withMoneyNow(v, 'Deposit received'))).toMatchObject({ dueDate: now });
        // The page keeps what they accepted; the email, the message's list and the PDF of the change say the day it would be.
        if (waits) expect(quoteEmailAbout('updated', true, w.link.snapshot, v).moneyIn).toMatchObject({ dueDate: then });
        const rows = { gig: w.gig, link: w.link };
        if (waits) expect(quoteMoneyIn(4700, 'USD', DEPOSIT, rows.gig, rows.link as never, true).dueDate).toBe(then);
        expect(quoteMoneyIn(4700, 'USD', DEPOSIT, rows.gig, rows.link as never).dueDate).toBe(now);
        if (!all && !waits) {
          const words = acceptedMessage({ clientName: 'Nora Patel', eventName: 'Patel wedding' }, w.link as never, FIRST as never, rows as never, 'en', { bandName: 'Velvet Static' });
          expect(words).toContain(`due by ${new Date(`${now}T12:00:00`).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}.`);
        }
        const o = moneyOverview(overviewOf(w), { year: 2027, today: TODAY, currency: 'USD' });
        expect(o.owing.map((c) => c.dueDate)).toEqual(all ? [] : [now]);
      });
    });
  });
});

// 5, M1: the gig was already on June 19, moved on its own page, when the quote was changed to June 19. The page said the
// 19th, the email of the change the 26th.
describe('the gig moved on its own page too, the quote to June 19', () => {
  const [G, N, W] = ['2027-06-12', '2027-06-19', '2027-06-26'];
  type Own = Parameters<typeof world>[4];
  // [asked by, moves on its page, the day while they are asked, the day the change says, the day after a yes, after a no]
  const ORDERS: [string, string, Own, string, string, string, string][] = [
    ['first to the same day', G, { before: [N] }, N, N, N, N],
    ['first to the same day, asked 7 days after', N, { before: [N] }, W, W, W, W],
    ['first to the same day, asked by it since', G, { before: [N], asked: N }, N, N, N, N],
    ['first to another day', G, { before: [W] }, W, N, N, W],
    ['first to another day, a day picked by hand in between', '2027-06-05', { before: ['2027-06-01'] }, '2027-06-01', '2027-06-05', '2027-06-05', '2027-06-01'],
    ['there and back first', G, { before: [N, G] }, G, N, N, G],
    ['after, to the same day', G, { after: [N] }, N, N, N, N],
    ['after, to another day', G, { after: [W] }, W, N, W, W],
    ['before and after', G, { before: [W], after: [N] }, N, N, N, N],
  ];
  describe.each(ORDERS)('%s', (_n, was, own, open, then, yes, no) => {
    it.each(ANSWERS)('%s', async (answer) => {
      const w = world('the day only', 'the deposit and $500, the balance asked', answer, was, own);
      const waits = answer === 'no answer yet';
      const now = waits ? open : answer === 'no' ? no : yes;
      const v = viewOf(w);
      const rows = { gig: w.gig, link: { ...w.link, responded_at: '2026-12-21T15:00:00Z' } };
      expect([w.link.balance.dueDate, w.link.balance_sent.dueDate, paidAndLeft(withMoneyNow(v, 'Deposit received'))]).toMatchObject([now, now, { dueDate: now }]);
      expect(quoteMoneyIn(4700, 'USD', DEPOSIT, rows.gig, rows.link as never).dueDate).toBe(now);
      expect(moneyOverview(overviewOf(w), { year: 2027, today: TODAY, currency: 'USD' }).owing.map((c) => c.dueDate)).toEqual([now]);
      const about = quoteEmailAbout('updated', true, w.link.snapshot, v);
      expect(about.moneyIn).toMatchObject({ dueDate: waits ? then : now });
      // The PDF that goes with it.
      const p = waits || answer !== 'no' ? CHANGES['the day only'] : FIRST;
      expect(quoteMoneyIn(4700, 'USD', DEPOSIT, rows.gig, rows.link as never, waits).dueDate).toBe(waits ? then : now);
      h.gig.mockResolvedValue({ data: rows.gig, error: null });
      h.state.mockResolvedValue({ data: { link: rows.link, activity: [] }, error: null });
      await generateQuotePdf({ id: 'q1', status: 'ACCEPTED', quoteNumber: 'Q-1', clientName: 'Nora Patel', eventName: 'Patel wedding', eventDate: p.date, createdAt: '2026-12-20T15:00:00Z', validityDays: 30, currency: 'USD', baseFee: 4700, subtotal: 4700, vatExempt: true, depositPercentage: 30 } as Partial<Quote>, 'Velvet Static', settings, 'en', { asking: waits });
      const words = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
      expect(pdf.texts().slice(pdf.texts().lastIndexOf('Payment plan'))).toContain(`By ${words(waits ? then : now)}`);
    });
  });
  it('a change with no day in it: the balance stays with the gig', () => {
    const w = world('up', 'the deposit and $500, the balance asked', 'no answer yet', G, { before: [N] });
    const v = viewOf(w);
    const same = { ...v, change: { ...v.change, quote: { ...FIRST, end: '23:30' } } };
    expect(paidAndLeft(same, { change: true })).toMatchObject({ dueDate: N });
    expect(quoteMoneyIn(4700, 'USD', DEPOSIT, w.gig, { ...w.link, change: { snapshot: FIRST } } as never, true).dueDate).toBe(N);
  });
});

describe('accepted by phone, before the page went out', () => {
  it.each(['nothing', 'the deposit', 'the deposit and $500, the balance asked'])('in: %s. The page, the message and the email have nothing to accept', (came) => {
    const { gig, link, paid } = MONEY[came];
    const quote = { id: 'q1', status: 'accepted', client_name: 'Nora Patel', accepted_at: '2026-12-21T15:00:00Z' };
    const l: Row = { id: 'l1', quote_id: 'q1', token: 'tok', status: 'sent', version: 1, snapshot: FIRST, accepted_snapshot: null, balance_sent: null, balance_sent_at: null, balance_paid_at: null, deposit_received_amount: null, ...structuredClone(link ?? {}) };
    demoPageOut(l, quote);
    const w = { link: l, gig: { id: 'e1', status: 'confirmed', currency: 'USD', event_type: 'gig', event_date: '2027-06-12', fee: 4700, deposit_paid: false, deposit_amount: DEPOSIT, payment_status: 'pending', ...gig } as Row };
    const v = viewOf(w);
    expect([v.status, v.quote.total, l.responded_at]).toEqual(['accepted', 4700, quote.accepted_at]);
    expect(paidAndLeft(withMoneyNow(v, 'Deposit received'))).toMatchObject({ total: 4700, paid, left: 4700 - paid });
    expect(quoteEmailAbout('sent', true, FIRST, v).kind).toBe('accepted');
    const words = acceptedMessage({ clientName: 'Nora Patel', eventName: 'Patel wedding' }, l as never, FIRST as never, { gig: w.gig, link: l } as never, 'en', { bandName: 'Velvet Static' });
    expect(words).toContain('accepted for "Patel wedding" · June 12, 2027: $4,700.');
    expect(words).not.toMatch(/accept it, decline it|sent you a quote/);
    oneMoney(w, 4700, paid);
  });
  it('a quote nobody answered goes out as a question', () => {
    const l: Row = { status: 'sent', version: 1, snapshot: FIRST };
    demoPageOut(l, { status: 'sent' });
    expect(l.status).toBe('sent');
  });
});

describe('a copy takes the place of the first quote, the deposit and $500 in', () => {
  it.each([['the same price', 4700, 'balance_asked'], ['another price', 5200, 'balance_again']])('at %s', (_, total, state) => {
    const m = MONEY['the deposit and $500, the balance asked'];
    const base = { band_id: 'b1', status: 'accepted', currency: 'USD', event_date: '2027-06-12', client_name: 'Nora Patel', client_email: 'nora@example.com' };
    const db: Record<string, Row[]> = {
      quotes: [{ ...base, id: 'q1', total: 4700, converted_to_event_id: 'e1' }, { ...base, id: 'q2', total, converted_to_event_id: 'e2' }],
      quote_links: [
        { id: 'l1', quote_id: 'q1', token: 'tok', status: 'accepted', version: 1, accepted_version: 1, snapshot: FIRST, accepted_snapshot: FIRST, ...structuredClone(m.link) },
        { id: 'l2', quote_id: 'q2', token: 'tok2', status: 'accepted', version: 1, accepted_version: 1, snapshot: page(total), accepted_snapshot: page(total), balance_sent: null, balance_sent_at: null },
      ],
      quote_activity: [...ASKED],
      events: [{ ...base, id: 'e1', quote_id: 'q1', status: 'confirmed', event_type: 'gig', fee: 4700, ...m.gig }, { ...base, id: 'e2', quote_id: 'q2', status: 'confirmed', event_type: 'gig', fee: total, deposit_paid: false, payment_status: 'pending' }],
    };
    let n = 0;
    const ctx = { table: (t: string) => (db[t] ??= []), persist: () => {}, uuid: () => `id${++n}`, uid: 'me', isAdmin: () => true, paid: () => {}, publish: () => ({}) };
    expect(demoQuoteChangeRpc('bw_quote_replace', { p_quote_id: 'q2', p_first_id: 'q1' }, ctx as never).data).toMatchObject({ done: true });
    const w = { link: db.quote_links[1], gig: db.events[0] };
    const turn = quoteTurn({ status: 'ACCEPTED', eventDate: '2027-06-12', depositRequired: true, depositPercentage: 30 } as never, signalsOf(w.link as never, [], w.gig, { ...w.gig, deposit_received: w.link.deposit_received_amount }), TODAY);
    expect(turn.state).toBe(state);
    expect(paidAndLeft(withMoneyNow(viewOf(w), 'Deposit received'))).toMatchObject({ total, paid: 1910, left: total - 1910, dueDate: total === 4700 ? '2027-06-01' : null });
    oneMoney(w, total, 1910);
  });
});
