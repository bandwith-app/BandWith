import { describe, expect, it } from 'vitest';
import { groupQuotes, quoteStateText, quoteStepLabel, quoteTurn, signalsOf, type QuoteSignals } from '@/lib/quoteTurn';

// 2.0: the Quotes list says whose turn it is. Today is Monday, Nov 16, 2026.
const TODAY = '2026-11-16';
const t = (s: string) => s;
const none: QuoteSignals = {
  question: null, replied: false, viewedAt: null, changed: false, newClient: false, linkOff: false, toldAt: null,
  gig: 'none', gigDate: null, depositReceived: null, balanceAsked: false, paid: null,
};
const quote = (over: Record<string, unknown> = {}) => ({ id: 'q', status: 'SENT', validUntil: '2026-12-01', eventDate: '2026-12-31', depositRequired: true, depositPercentage: 30, ...over }) as any;
const turn = (q: Record<string, unknown>, s: Partial<QuoteSignals> | null = {}) => quoteTurn(quote(q), s && { ...none, ...s }, TODAY);
const line = (kind: string, body: string | null = null, i = 0) => ({ kind, body, created_at: `2026-11-1${i}T12:00:00Z` });

describe('quoteTurn: one state, one next step', () => {
  it.each([
    ['a draft', { status: 'DRAFT' }, {}, 'drafts', 'draft', 'send'],
    ['a draft for a day gone by', { status: 'DRAFT', eventDate: '2026-11-14' }, {}, 'drafts', 'draft', 'renew'],
    ['a question from the client', { status: 'NEGOTIATING' }, { question: 'Until when?' }, 'turn', 'question', 'reply'],
    ['expired with nobody answering', { validUntil: '2026-11-14' }, {}, 'turn', 'expired', 'renew'],
    ['changed after it went out', {}, { changed: true }, 'turn', 'changed', 'update'],
    ['its gig moved', {}, { gigApart: true, changed: true }, 'turn', 'gig_apart', 'match'],
    ['its link turned off', {}, { linkOff: true }, 'turn', 'link_off', 'link'],
    ['moved to another client', {}, { newClient: true }, 'turn', 'new_client', 'send'],
    ['sent', {}, {}, 'waiting', 'sent', 'remind'],
    ['opened', {}, { viewedAt: '2026-11-14T10:00:00Z' }, 'waiting', 'opened', 'remind'],
    ['the band answered', { status: 'NEGOTIATING' }, { replied: true }, 'waiting', 'replied', 'remind'],
    ['accepted, no gig', { status: 'ACCEPTED' }, {}, 'turn', 'no_gig', 'gig'],
    ['accepted, gig to confirm', { status: 'ACCEPTED' }, { gig: 'pending' }, 'turn', 'gig_waiting', 'gig'],
    ['accepted, deposit missing', { status: 'ACCEPTED' }, { gig: 'confirmed', depositReceived: false }, 'waiting', 'deposit_due', 'deposit'],
    ['accepted, no deposit asked', { status: 'ACCEPTED', depositRequired: false }, { gig: 'confirmed', depositReceived: false }, 'booked', 'accepted', null],
    ['accepted, deposit in', { status: 'ACCEPTED' }, { gig: 'confirmed', depositReceived: true }, 'booked', 'deposit_received', null],
    ['asked about a change', { status: 'ACCEPTED' }, { gig: 'confirmed', depositReceived: true, changeAsked: true }, 'waiting', 'change_asked', null],
    ['asked about a change, then the gig was canceled', { status: 'ACCEPTED' }, { gig: 'cancelled', changeAsked: true }, 'closed', 'gig_cancelled', null],
    ['asked, then a yes to another price', { status: 'ACCEPTED', eventDate: '2027-04-17' }, { gig: 'confirmed', depositReceived: true, balanceAgain: true }, 'turn', 'balance_again', 'balance'],
    ['the same, played', { status: 'ACCEPTED', eventDate: '2026-11-14' }, { gig: 'confirmed', balanceAgain: true }, 'turn', 'balance_again', 'balance'],
    ['played, balance to ask', { status: 'ACCEPTED', eventDate: '2026-11-14' }, { gig: 'confirmed', depositReceived: true }, 'turn', 'balance_due', 'balance'],
    ['played, balance asked', { status: 'ACCEPTED', eventDate: '2026-11-14' }, { gig: 'confirmed', balanceAsked: true }, 'waiting', 'balance_asked', 'balance'],
    ['played and paid', { status: 'ACCEPTED', eventDate: '2026-11-14' }, { gig: 'confirmed', paid: true }, 'closed', 'paid', null],
    ['its gig canceled', { status: 'ACCEPTED' }, { gig: 'cancelled' }, 'closed', 'gig_cancelled', null],
    ['declined', { status: 'DECLINED' }, {}, 'closed', 'declined', null],
    ['the day went by', { eventDate: '2026-11-10' }, { question: 'Hello?' }, 'closed', 'past', null],
  ] as const)('%s', (_name, q, s, group, state, step) => {
    expect(turn(q as any, s as any)).toEqual({ group, state, step });
  });

  it('F5: a change waiting for the client is on its row, until they answer', () => {
    const link = { status: 'accepted', first_viewed_at: null, revoked_at: null };
    const of = (more: object) => quoteTurn(quote({ status: 'ACCEPTED' }), signalsOf({ ...link, ...more }, [], { status: 'confirmed', event_date: '2026-12-31' }, { deposit_paid: true, payment_status: 'partial' }), TODAY);
    expect(quoteStateText(of({ change_status: 'asked' }).state, t)).toBe('Change asked, no answer yet');
    for (const change_status of ['declined', 'accepted', 'withdrawn', null, undefined]) expect(of({ change_status }).state).toBe('deposit_received');
  });

  it('a yes to another price after the balance was asked: said, and asked again; not while another change waits, nor with nothing left', () => {
    const of = (more: object) => quoteTurn(quote({ status: 'ACCEPTED' }), signalsOf({ status: 'accepted', first_viewed_at: null, revoked_at: null, ...more }, [], { status: 'confirmed', event_date: '2026-12-31' }, { deposit_paid: true, payment_status: 'partial' }), TODAY);
    expect(of({ balance_left: '3290' })).toEqual({ group: 'turn', state: 'balance_again', step: 'balance' });
    expect(quoteStepLabel(of({ balance_left: '3290' }), t)).toBe('Request balance');
    expect(of({ balance_left: '3290', balance_sent_at: '2026-11-10T15:00:00Z' }).state).toBe('balance_asked');
    expect(of({ balance_left: '3290', change_status: 'asked' }).state).toBe('change_asked');
    expect(of({ balance_left: '0' }).state).toBe('deposit_received');
  });

  it('with nothing read (offline) it says only what the quote itself says', () => {
    expect(turn({ status: 'ACCEPTED' }, null)).toEqual({ group: 'booked', state: 'accepted', step: null });
    expect(turn({ status: 'NEGOTIATING' }, null)).toEqual({ group: 'waiting', state: 'discussing', step: null });
  });

  it('valid until today is still open, and the day after too (a client in another time zone, as on their page)', () => {
    expect(turn({ validUntil: TODAY }).state).toBe('sent');
    expect(turn({ validUntil: '2026-11-15' }).state).toBe('sent');
  });

  // Two-day walk, Dec 25: a quote sent a minute ago already offered "Remind".
  it.each([
    ['sent today', '2026-11-16', '2026-12-16', 'sent_today', null],
    ['two days ago', '2026-11-14', '2026-12-16', 'sent', null],
    ['three days ago', '2026-11-13', '2026-12-16', 'sent', 'remind'],
    ['yesterday, but it runs out tomorrow', '2026-11-15', '2026-11-17', 'sent', 'remind'],
    ['today, and it runs out tomorrow', '2026-11-16', '2026-11-17', 'sent_today', null],
  ])('a reminder waits for its moment: %s', (_name, day, validUntil, state, step) => {
    const at = `${day}T12:00:00`;
    expect(turn({ validUntil }, { toldAt: at })).toEqual({ group: 'waiting', state, step });
    expect(turn({ validUntil, sentAt: at }, null)).toEqual({ group: 'waiting', state, step });
    expect(turn({ validUntil }, { toldAt: at, viewedAt: at })).toEqual({ group: 'waiting', state: 'opened', step });
    expect(turn({ validUntil, status: 'NEGOTIATING' }, { toldAt: at, replied: true })).toEqual({ group: 'waiting', state: 'replied', step });
  });
  it('sent today is said so', () => {
    expect(quoteStateText('sent_today', t)).toBe('Sent today, not opened yet');
  });

  it('no next step ever promises a payment', () => {
    for (const step of ['send', 'reply', 'update', 'renew', 'link', 'match', 'remind', 'gig', 'deposit', 'balance'] as const) {
      expect(quoteStepLabel({ group: 'turn', state: 'sent', step }, t)).not.toMatch(/\bpay\b/i);
    }
    expect(quoteStepLabel(turn({ status: 'ACCEPTED' }, { gig: 'confirmed', depositReceived: false }), t)).toBe('Mark received');
    expect(quoteStateText('deposit_due', t)).toBe('Accepted, deposit not here yet');
  });
});

describe('signalsOf: what the client’s page and the history say', () => {
  const link = { status: 'sent', first_viewed_at: null, revoked_at: null };
  it('a question waits until the band answers, by message or by sending the quote again; a reminder is not an answer', () => {
    expect(signalsOf(link, [line('sent'), line('client_message', 'Two sets?', 1)], null, null).question).toBe('Two sets?');
    expect(signalsOf(link, [line('client_message', 'Two sets?'), line('reminded', null, 1)], null, null).question).toBe('Two sets?');
    for (const kind of ['band_reply', 'resent']) {
      const s = signalsOf(link, [line('client_message', 'Two sets?'), line(kind, 'Yes', 1)], null, null);
      expect([s.question, s.replied]).toEqual([null, true]);
    }
  });
  it('changed: only when the change came after the last send', () => {
    expect(signalsOf(link, [line('sent'), line('updated', null, 1)], null, null).changed).toBe(true);
    expect(signalsOf(link, [line('updated'), line('sent', null, 1)], null, null).changed).toBe(false);
  });
  it('the last word from the band: a send, a reminder or a reply; an edit nobody was told is not one', () => {
    expect(signalsOf(link, [line('sent'), line('updated', null, 1)], null, null).toldAt).toBe('2026-11-10T12:00:00Z');
    expect(signalsOf(link, [line('sent'), line('reminded', null, 4)], null, null).toldAt).toBe('2026-11-14T12:00:00Z');
    expect(signalsOf(link, [line('client_message', 'Two sets?'), line('band_reply', 'Yes', 5)], null, null).toldAt).toBe('2026-11-15T12:00:00Z');
  });
  it('another client: the old conversation is not theirs', () => {
    const s = signalsOf({ ...link, status: 'draft' }, [line('client_message', 'Two sets?'), line('link_rotated', 'recipient_changed', 1)], null, null);
    expect([s.newClient, s.question]).toEqual([true, null]);
  });
  it('the deposit is only what somebody marked', () => {
    expect(signalsOf(link, [], { status: 'confirmed' }, null).depositReceived).toBeNull();
    expect(signalsOf(link, [], { status: 'confirmed' }, { deposit_paid: true }).depositReceived).toBe(true);
  });
});

describe('groupQuotes', () => {
  it('what waits for the band first, the client’s question on top, then by the day of the gig; empty groups are not there', () => {
    const list = [
      quote({ id: 'draft', status: 'DRAFT' }),
      quote({ id: 'sent' }),
      quote({ id: 'expired', validUntil: '2026-11-14', eventDate: '2026-11-20' }),
      quote({ id: 'asked', status: 'NEGOTIATING', eventDate: '2027-02-01' }),
    ];
    const groups = groupQuotes(list, { asked: { ...none, question: 'Hi?' }, sent: none, expired: none }, TODAY);
    expect(groups.map((g) => [g.group, g.rows.map((r) => r.quote.id)])).toEqual([
      ['turn', ['asked', 'expired']],
      ['waiting', ['sent']],
      ['drafts', ['draft']],
    ]);
  });
});

describe('a price changed after "paid" (338)', () => {
  const gig = { status: 'confirmed', event_date: '2026-11-01' };
  const of = (money: Record<string, unknown>, today = '2026-11-20') =>
    quoteTurn({ status: 'ACCEPTED', eventDate: '2026-11-01' } as never, signalsOf(null, [], gig as never, { payment_status: 'paid', deposit_paid: true, kept_amount: null, ...money } as never), today);
  it('says what the gig, Money and Home say', () => {
    expect(of({ fee: 700, paid_amount: 600 })).toEqual({ group: 'turn', state: 'rest_due', step: 'balance' });
    expect(of({ fee: 700, paid_amount: 600 }, '2026-10-20')).toEqual({ group: 'booked', state: 'rest_due', step: null });
    expect(of({ fee: 600, paid_amount: 6000 })).toEqual({ group: 'turn', state: 'not_settled', step: 'balance' });
    // Only a deposit came in, more than the price is now: the quote's own record of it comes first.
    const deposit = { payment_status: 'partial', paid_amount: null, deposit_paid: true, fee: 200, deposit_amount: 60 };
    expect(of({ ...deposit, deposit_amount: 300 })).toEqual({ group: 'turn', state: 'not_settled', step: 'balance' });
    expect(of(deposit).state).not.toBe('not_settled');
    expect(of({ ...deposit, deposit_received: 300 }).state).toBe('not_settled');
    expect(of({ ...deposit, deposit_received: 300, kept_amount: 300 }).state).not.toBe('not_settled');
    expect(quoteStateText('rest_due', (x) => x)).toBe('Still to collect');
    expect(quoteStateText('not_settled', (x) => x)).toBe('Not settled');
    for (const m of [{ fee: 600, paid_amount: 600 }, { fee: 700, paid_amount: null }, { fee: 700 }]) expect(of(m).state).toBe('paid');
  });
});
