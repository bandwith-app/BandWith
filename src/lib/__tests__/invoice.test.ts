import { describe, expect, it } from 'vitest';
import {
  buildClientInvoice,
  invoiceNotFiscal,
  invoiceNumber,
  invoiceSeries,
  readClientInvoice,
} from '@/lib/invoice';

describe('invoice number (plan F5, D6)', () => {
  it('prints the band series as year and three digits', () => {
    expect(invoiceSeries({ year: 2026, seq: 14 })).toBe('2026-014');
    expect(invoiceSeries({ year: 2026, seq: 1 })).toBe('2026-001');
    expect(invoiceSeries({ year: 2026, seq: 1234 })).toBe('2026-1234');
  });

  it('is INV- / RCPT- in English and the bare series in the other languages', () => {
    const inv = { year: 2026, seq: 14 };
    expect(invoiceNumber('invoice', inv, 'en')).toBe('INV-2026-014');
    expect(invoiceNumber('receipt', inv, 'en')).toBe('RCPT-2026-014');
    expect(invoiceNumber('invoice', inv, 'it')).toBe('2026-014');
    expect(invoiceNumber('receipt', inv, 'it')).toBe('2026-014');
    expect(invoiceNumber('invoice', inv, 'de')).toBe('2026-014');
  });

  it('has no number until the server gave one', () => {
    expect(invoiceNumber('invoice', null, 'en')).toBeNull();
    expect(invoiceNumber('invoice', { issuedOn: '2026-12-01' } as { year?: number; seq?: number }, 'en')).toBeNull();
    expect(invoiceNumber('invoice', { year: 2026, seq: 0 }, 'en')).toBeNull();
    expect(invoiceNumber('invoice', { year: 2026, seq: 1.5 }, 'en')).toBeNull();
  });
});

describe('"not a fiscal invoice" (D6: where a fiscal one exists, Italy)', () => {
  it('is said for a band invoicing from Italy, in any language', () => {
    expect(invoiceNotFiscal('IT', 'en')).toBe(true);
    expect(invoiceNotFiscal('it', 'de')).toBe(true);
  });
  it('is said on an Italian document, whatever the country on file', () => {
    expect(invoiceNotFiscal('', 'it')).toBe(true);
    expect(invoiceNotFiscal(null, 'it')).toBe(true);
  });
  it('is not said for a US band in English', () => {
    expect(invoiceNotFiscal('US', 'en')).toBe(false);
    expect(invoiceNotFiscal(undefined, 'en')).toBe(false);
  });
});

describe('buildClientInvoice', () => {
  const quote = { clientName: 'Emma Parker', clientCompany: 'Parker Events LLC', clientEmail: ' emma.parker@example.com ' };

  it('carries the number given, the issue date and who pays', () => {
    expect(buildClientInvoice({ year: 2026, seq: 14, issuedOn: '2026-12-01' }, quote, { country: 'US', lang: 'en' })).toEqual({
      year: 2026,
      seq: 14,
      issuedOn: '2026-12-01',
      payer: { name: 'Emma Parker', company: 'Parker Events LLC', email: 'emma.parker@example.com' },
    });
  });

  it('adds the not-fiscal flag for Italy only', () => {
    expect(buildClientInvoice({ year: 2026, seq: 1, issuedOn: '2026-12-01' }, quote, { country: 'IT', lang: 'it' }).notFiscal).toBe(true);
    expect('notFiscal' in buildClientInvoice({ year: 2026, seq: 1, issuedOn: '2026-12-01' }, quote, { country: 'US', lang: 'en' })).toBe(false);
  });

  it('without a number yet (preview, database before 211) keeps the payer and the day', () => {
    expect(buildClientInvoice(null, { clientName: 'Emma Parker' }, { country: 'US', lang: 'en', today: '2026-12-01' })).toEqual({
      issuedOn: '2026-12-01',
      payer: { name: 'Emma Parker' },
    });
  });

  it('drops the wizard placeholder name and clips long values', () => {
    expect(buildClientInvoice(null, { clientName: 'Client', clientEmail: '' }, { lang: 'en' })).toEqual({});
    const long = buildClientInvoice(null, { clientName: 'x'.repeat(300) }, { lang: 'en' });
    expect(long.payer?.name.length).toBe(120);
  });

  it('is stable: the same facts give the same block (a reminder is not an update)', () => {
    const a = buildClientInvoice({ year: 2026, seq: 14, issuedOn: '2026-12-01' }, quote, { country: 'US', lang: 'en', today: '2026-12-09' });
    const b = buildClientInvoice({ year: 2026, seq: 14, issuedOn: '2026-12-01' }, quote, { country: 'US', lang: 'en', today: '2026-12-20' });
    expect(a).toEqual(b);
  });
});

describe('readClientInvoice (what a page or a PDF trusts of a stored balance)', () => {
  it('reads a well-formed block', () => {
    expect(readClientInvoice({ year: 2026, seq: 14, issuedOn: '2026-12-01', payer: { name: 'Emma Parker', email: 'e@example.com' }, notFiscal: true })).toEqual({
      year: 2026,
      seq: 14,
      issuedOn: '2026-12-01',
      payer: { name: 'Emma Parker', email: 'e@example.com' },
      notFiscal: true,
    });
  });
  it('drops anything malformed and returns null for nothing', () => {
    expect(readClientInvoice(null)).toBeNull();
    expect(readClientInvoice('INV-1')).toBeNull();
    expect(readClientInvoice({ year: '2026', seq: -1, issuedOn: 'tomorrow', payer: { name: 5 } })).toBeNull();
    expect(readClientInvoice({ year: 2026, seq: 2, issuedOn: 'x' })).toEqual({ year: 2026, seq: 2 });
  });
});
