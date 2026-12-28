/** The third walk, S2: sharing an accepted or paid quote told the client to "accept it, decline it". The message says what their page says now. */
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
import { loadLocale, translate, type Locale } from '@/lib/i18n';
import { acceptedMessage } from '../clientMessage';

const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
const snap = { total: 3200, totalLabel: '$3,200', currency: 'USD', date: '2027-01-02', deposit: { percent: 30, amount: 960, dueDate: '2026-12-31' } };
const gig = (o = {}) => ({ id: 'g', status: 'confirmed', currency: 'USD', fee: 3200, deposit_paid: false, deposit_amount: 960, payment_status: 'pending', ...o });
const asked = { v: 1, currency: 'USD', total: 3200, other: 0, received: [], amount: 2240, dueDate: '2027-01-10', bank: null, stripeUrl: null };
const paidDeposit = { deposit_paid: true, payment_status: 'partial' };
const say = (g: object | null, link: object = {}, lang: Locale = 'en', now: object = snap) =>
  acceptedMessage(
    { clientName: 'Emma Parker', eventName: 'Hudson Valley Wedding', eventDate: '2027-02-02' },
    { token: 't', accepted_snapshot: snap } as never,
    now as never,
    g ? ({ gig: g, link } as never) : null,
    lang,
    { bandName: 'Velvet Static' },
  );

beforeAll(async () => {
  for (const l of LANGS) await loadLocale(l);
});

describe('the message with the link of an accepted quote', () => {
  const lead = 'Here is the quote you accepted for "Hudson Valley Wedding" · January 2, 2027: $3,200.';
  it.each([
    ['the deposit to pay', gig(), {}, ' The deposit that confirms the date is $960, due by December 31, 2026.'],
    ['the deposit received', gig(paidDeposit), { deposit_received_amount: 960 }, ' You already paid $960. The balance is $2,240.'],
    ['the balance asked', gig(paidDeposit), { deposit_received_amount: 960, balance_sent: asked, balance_sent_at: '2027-01-03T15:00:00Z' }, ' You already paid $960. The balance is $2,240, due by January 10, 2027.'],
    ['the balance asked, no deposit in', gig(), { balance_sent: { ...asked, amount: 3200 }, balance_sent_at: '2027-01-03T15:00:00Z' }, ' The balance is $3,200, due by January 10, 2027.'],
    ['paid in full', gig({ ...paidDeposit, payment_status: 'paid', paid_amount: 3200 }), { deposit_received_amount: 960 }, ' It’s paid in full. Thank you!'],
    ['the gig is off', gig({ status: 'cancelled' }), {}, ''],
    ['the money not read', null, {}, ''],
  ])('%s', (_name, g, link, more) => {
    const text = say(g, link);
    expect(text.split('\n')[2]).toBe(lead + more);
    expect(text).toContain('You can see it here:');
    expect(text).not.toMatch(/accept it, decline it|sent you a quote/);
  });

  it('the price as they accepted it, as on their page, not one saved since', () => {
    expect(say(gig(), {}, 'en', { ...snap, total: 3700, totalLabel: '$3,700', date: '2027-02-02' }).split('\n')[2]).toContain(lead);
  });

  it.each(LANGS)('in the client’s language, whole (%s)', (lang) => {
    const text = say(gig(paidDeposit), { deposit_received_amount: 960, balance_sent: asked, balance_sent_at: '2027-01-03T15:00:00Z' }, lang);
    if (lang !== 'en') expect(text).not.toMatch(/You already|The balance|Here is the quote/);
    expect(text).not.toContain(translate(lang, 'Open it here to accept it, decline it or ask a question:'));
    expect(text.replace(/\D/g, '')).toContain('2240');
    expect(text).not.toMatch(/undefined|NaN|\{\w+\}/);
  });
});
