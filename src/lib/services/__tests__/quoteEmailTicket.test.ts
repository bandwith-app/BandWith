/**
 * Quote + invoice redesign ("Stage ticket", approved 11-30): the quote and
 * balance emails open on the same ticket as the client's page. The band's
 * name (or logo) on top, the event and the amount on a ticket in the band's
 * colour (BandWith ink + lime by default), then "How it goes": accept, the
 * deposit when one is asked, the balance.
 */
import { describe, expect, it } from 'vitest';
import { quoteBalanceEmailVars, quoteEmailVars } from '../../../../supabase/functions/_shared/quote-email-strings';
import { renderEmail } from '../../../../supabase/functions/_shared/email-templates';

const quote = {
  kind: 'sent' as const,
  lang: 'en' as const,
  band: 'Hudson Brass Co.',
  ref: 'Q-2026-0042',
  event: 'Chen–Ramirez Wedding',
  date: 'June 12, 2027',
  total: '$8,900',
  clientName: 'Ava',
  to: 'ava.chen@example.com',
  url: 'https://app.bandwith.fun/quote.html?t=' + 'b'.repeat(64),
  pdfAttached: true,
  deposit: '$2,670',
};
const quoteHtml = (over: Partial<Parameters<typeof quoteEmailVars>[0]> = {}) =>
  renderEmail('quote-link', quoteEmailVars({ ...quote, ...over })).html;

const balance = {
  v: 1,
  currency: 'USD',
  total: 8900,
  received: [{ label: 'Deposit received', amount: 2670 }],
  amount: 6230,
  amountLabel: '$6,230',
  dueDate: '2027-06-05',
  reference: 'Q-2026-0042 · Balance',
  bank: [{ label: 'Account number', value: '000123456789' }],
  stripeUrl: null,
  cash: null,
};
const balanceHtml = (brand?: { color?: string; logo?: string }) =>
  renderEmail(
    'quote-balance',
    quoteBalanceEmailVars({
      kind: 'sent',
      lang: 'en',
      band: 'Hudson Brass Co.',
      ref: 'Q-2026-0042',
      event: 'Chen–Ramirez Wedding',
      date: 'June 12, 2027',
      clientName: 'Ava',
      to: 'ava.chen@example.com',
      url: quote.url,
      balance,
      brand,
    }),
  ).html;

describe('the quote email, Stage ticket', () => {
  it('the ticket in BandWith ink with a lime button by default, the band name on top', () => {
    const html = quoteHtml();
    expect(html).toContain('data-ticket');
    expect(html).toMatch(/data-ticket[^>]*background:#050505/);
    expect(html).toMatch(/background:#D5FB46[^"]*"><a href="https:\/\/app\.bandwith\.fun\/quote\.html/);
    expect(html).toContain('Hudson Brass Co.');
    expect(html).not.toContain('<img src=""');
  });

  it('the band\'s own colour on the ticket, and its logo when it set one', () => {
    const html = quoteHtml({ brand: { color: '#0e5e6f', logo: 'https://x.co/logo.png' } });
    expect(html).toMatch(/data-ticket[^>]*background:#0E5E6F/);
    expect(html).not.toMatch(/data-ticket[^>]*background:#050505/);
    expect(html).toContain('<img src="https://x.co/logo.png"');
    expect(html).toContain('alt="Hudson Brass Co."');
  });

  it('a logo link that is not https and a colour that is not one are ignored', () => {
    const html = quoteHtml({ brand: { color: 'red;x:y', logo: 'javascript:alert(1)' } });
    expect(html).toMatch(/data-ticket[^>]*background:#050505/);
    expect(html).not.toContain('javascript:');
  });

  it('the total and the deposit on the ticket stub', () => {
    const html = quoteHtml();
    expect(html).toContain('$8,900');
    expect(html).toMatch(/Deposit[\s\S]{0,400}\$2,670/);
  });

  it('how it goes: accept, the deposit, the balance', () => {
    const html = quoteHtml();
    expect(html).toContain('How it goes');
    expect(html).toMatch(/01[\s\S]*Accept[\s\S]*02[\s\S]*Deposit \$2,670[\s\S]*03[\s\S]*Balance/);
  });

  it('no deposit asked: accept, then the payment (no deposit step, no deposit on the stub)', () => {
    const html = quoteHtml({ deposit: '' });
    expect(html).not.toContain('Deposit');
    expect(html).toMatch(/01[\s\S]*Accept[\s\S]*02[\s\S]*Payment/);
    expect(html).not.toContain('<!--');
  });

  it('a reply email keeps the band\'s message and has no steps', () => {
    const html = renderEmail('quote-reply', quoteEmailVars({ ...quote, kind: 'reply', reply: 'See you at the soundcheck!' })).html;
    expect(html).toContain('See you at the soundcheck!');
    expect(html).not.toContain('How it goes');
  });
});

describe('the balance email, the invoice ticket', () => {
  it('the balance due big on a lime ticket by default, with what was paid', () => {
    const html = balanceHtml();
    expect(html).toMatch(/data-ticket[^>]*background:#D5FB46/);
    expect(html).toContain('$6,230');
    expect(html).toContain('Paid $2,670 of $8,900');
  });

  it('English is American: "$", never "US$", and US dates', () => {
    const html = balanceHtml();
    expect(html).not.toContain('US$');
    expect(html).toContain('June 5, 2027');
  });

  it('the band\'s colour on the invoice ticket too', () => {
    expect(balanceHtml({ color: '#0E5E6F' })).toMatch(/data-ticket[^>]*background:#0E5E6F/);
  });
});

describe('renderEmail: optional blocks', () => {
  it('a block shows only when its value is set; never leaks a marker', () => {
    const html = quoteHtml({ deposit: '' });
    expect(html).not.toMatch(/if:|ifnot:/);
  });
});
