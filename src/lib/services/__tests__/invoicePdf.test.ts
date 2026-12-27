/**
 * Plan F5: the balance request as a numbered invoice PDF, and its receipt
 * once paid. English says Invoice / Receipt; Italian keeps "Richiesta di
 * saldo" / "Ricevuta" and says it is not a fiscal invoice.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { buildInvoicePdfBytes, invoiceFileName, type InvoicePdfInput } from '../invoicePdf';
import { loadLocale } from '@/lib/i18n';
import type { ClientBalance } from '@/quote/types';

const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

const balance: ClientBalance = {
  v: 1,
  currency: 'USD',
  total: 4700,
  received: [{ label: 'Deposit received', amount: 1410 }],
  other: 0,
  amount: 3290,
  amountLabel: '$3,290.00',
  dueDate: '2026-12-20',
  reference: 'Q-2026-0013 · Balance',
  bank: [
    { label: 'Account holder', value: 'Velvet Static LLC' },
    { label: 'Routing number', value: '021000021' },
  ],
  stripeUrl: 'https://buy.stripe.com/test_velvet',
  cash: null,
  note: 'Thank you (again)!',
  invoice: { year: 2026, seq: 14, issuedOn: '2026-12-01', payer: { name: 'Emma Parker', company: 'Parker Events LLC', email: 'emma.parker@example.com' } },
};
const input: InvoicePdfInput = {
  kind: 'invoice',
  bandName: 'Velvet Static',
  balance,
  eventTitle: 'Hudson Valley Wedding',
  eventDate: '2026-12-12',
  venue: 'Glenwood Manor, Cold Spring, NY',
  now: new Date(2026, 11, 1, 12, 0),
};

describe('invoice PDF (plan F5)', () => {
  beforeAll(() => loadLocale('it'));

  it('is a PDF with the number, issue and due date, who pays and what for', () => {
    const out = text(buildInvoicePdfBytes(input));
    expect(out.startsWith('%PDF-1.4')).toBe(true);
    expect(out.trimEnd().endsWith('%%EOF')).toBe(true);
    for (const s of ['VELVET STATIC', '(INVOICE) Tj', 'Invoice INV-2026-014', 'Dec 1, 2026', 'Dec 20, 2026', 'Emma Parker', 'Parker Events LLC', 'emma.parker@example.com', 'Hudson Valley Wedding', 'Dec 12, 2026', 'Glenwood Manor'])
      expect(out).toContain(s);
  });

  it('long names are whole, on more lines: who pays, what for, the account, the link', () => {
    const long = 'The Velvet Static and Hudson River Brass Orchestra of Lower Manhattan and Red Hook';
    const link = `https://buy.stripe.com/${'test0'.repeat(24)}`;
    const out = text(
      buildInvoicePdfBytes({
        ...input,
        bandName: long,
        eventTitle: long,
        venue: long,
        balance: { ...balance, stripeUrl: link, bank: [{ label: 'Account holder', value: long }], invoice: { ...balance.invoice!, payer: { name: long, company: long, email: 'events@example.com' } } },
      }),
    );
    expect(out).not.toContain('\x85');
    const drawn = [...out.matchAll(/\(((?:\\.|[^\\()])*)\) Tj/g)].map((m) => m[1]);
    expect(drawn.join('')).toContain(link);
    expect(drawn.join(' ').split(long).length - 1).toBe(5);
  });

  it('the money, always two decimals: agreed total, what was received, what is due', () => {
    const out = text(buildInvoicePdfBytes(input));
    expect(out).toContain('($4,700.00) Tj');
    expect(out).toContain('$1,410.00) Tj');
    expect(out).toMatch(/\(Balance due\) Tj[\s\S]*\(\$3,290\.00\) Tj/);
  });

  it('how to pay: the bank rows, the reference, the payment link; the note with its parentheses escaped', () => {
    const out = text(buildInvoicePdfBytes(input));
    for (const s of ['Account holder', 'Velvet Static LLC', '021000021', 'Q-2026-0013', 'https://buy.stripe.com/test_velvet', 'Thank you \\(again\\)!']) expect(out).toContain(s);
  });

  it('a US band in English: no "not a fiscal invoice" line', () => {
    expect(text(buildInvoicePdfBytes(input))).not.toContain('fiscal');
  });

  it('the receipt has the same number, says paid and when, and asks for nothing', () => {
    const out = text(buildInvoicePdfBytes({ ...input, kind: 'receipt', paidOn: '2026-12-18T15:00:00Z' }));
    expect(out).toContain('(RECEIPT) Tj');
    expect(out).toContain('Receipt RCPT-2026-014');
    expect(out).toContain('Dec 18, 2026');
    expect(out).toMatch(/\(Paid\) Tj[\s\S]*\(-\$4,700\.00\) Tj/);
    expect(out).toMatch(/\(Balance due\) Tj[\s\S]*\(\$0\.00\) Tj/);
    expect(out).not.toContain('021000021');
    expect(out).not.toContain('buy.stripe.com');
  });

  it('a receipt after the price or the payment changed says the gig’s own sums, never more than came in', () => {
    const receipt = (gig: InvoicePdfInput['gig']) => text(buildInvoicePdfBytes({ ...input, kind: 'receipt', paidOn: '2026-12-18', gig }));
    // The price down to $4,000, and that is what the client paid.
    const lowered = receipt({ price: 4000, paid: 4000, currency: 'USD' });
    expect(lowered).toMatch(/\(Agreed total\) Tj[\s\S]*\(\$4,000\.00\) Tj[\s\S]*\(-\$4,000\.00\) Tj[\s\S]*\(\$0\.00\) Tj/);
    expect(lowered).not.toContain('4,700');
    // Less than the price came in: the rest is still due.
    expect(receipt({ price: 4700, paid: 4000, currency: 'USD' })).toMatch(/\(\$4,700\.00\) Tj[\s\S]*\(-\$4,000\.00\) Tj[\s\S]*\(\$700\.00\) Tj/);
    // More than the balance asked, or a gig in another currency: the balance as it was sent.
    for (const gig of [{ price: 5000, paid: 5000, currency: 'USD' }, { price: 4000, paid: 4000, currency: 'EUR' }]) expect(receipt(gig)).toMatch(/\(-\$4,700\.00\) Tj[\s\S]*\(\$0\.00\) Tj/);
  });

  it('Italian: "Richiesta di saldo" with the bare number, and it is not a fiscal invoice', () => {
    const it = { ...balance, invoice: { ...balance.invoice, notFiscal: true } };
    const out = text(buildInvoicePdfBytes({ ...input, balance: it, lang: 'it' }));
    expect(out).toContain('(RICHIESTA DI SALDO) Tj');
    expect(out).toContain('Richiesta di saldo n. 2026-014');
    expect(out).not.toContain('INV-');
    expect(out).toContain('non \xE8 una fattura');
    const receipt = text(buildInvoicePdfBytes({ ...input, balance: it, lang: 'it', kind: 'receipt', paidOn: '2026-12-18' }));
    expect(receipt).toContain('Ricevuta n. 2026-014');
    expect(receipt).not.toContain('RCPT-');
  });

  it('a balance sent before numbers existed still prints, without a number', () => {
    const out = text(buildInvoicePdfBytes({ ...input, balance: { ...balance, invoice: undefined } }));
    expect(out).toContain('(INVOICE) Tj');
    expect(out).not.toContain('INV-');
    expect(out).toContain('$3,290.00');
  });

  it('names the file after the number', () => {
    expect(invoiceFileName('invoice', balance.invoice, 'Hudson Valley Wedding', 'en')).toBe('Invoice_INV-2026-014.pdf');
    expect(invoiceFileName('receipt', balance.invoice, 'Hudson Valley Wedding', 'en')).toBe('Receipt_RCPT-2026-014.pdf');
    expect(invoiceFileName('invoice', null, 'Hudson Valley Wedding', 'en')).toBe('Invoice_Hudson_Valley_Wedding.pdf');
  });
});
