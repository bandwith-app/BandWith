/**
 * Simulator gate 12-18 #2: in the statement PDF the € overlapped the next
 * digit. Some viewers' built-in Helvetica has no width for €, so each PDF now
 * declares the widths of every WinAnsi character it may use (/Widths), and
 * the layout measures the characters above ASCII by their own width (a
 * middle dot is not as wide as a digit). Statements, invoices and contracts
 * share the same fonts.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { buildContractPdfBytes, textWidth, toWinAnsi } from '../contracts';
import { buildStatementPdfBytes } from '../statementPdf';
import { buildInvoicePdfBytes } from '../invoicePdf';
import type { ClientBalance } from '@/quote/types';

const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

/** The /Widths array of each font object in a PDF, by its base font. */
const widthsOf = (pdf: string): Record<string, number[]> => {
  const out: Record<string, number[]> = {};
  for (const m of pdf.matchAll(/\/BaseFont \/(Helvetica(?:-Bold)?)[^>]*?\/FirstChar 32 \/LastChar 255 \/Widths \[([\d ]+)\]/g)) {
    out[m[1]] = m[2].trim().split(/\s+/).map(Number);
  }
  return out;
};
const at = (widths: number[], ch: string) => widths[toWinAnsi(ch).charCodeAt(0) - 32];

const checkFonts = (pdf: string) => {
  const w = widthsOf(pdf);
  expect(Object.keys(w).sort()).toEqual(['Helvetica', 'Helvetica-Bold']);
  for (const font of Object.values(w)) {
    expect(font).toHaveLength(224);
    expect(at(font, '£')).toBe(556);
    expect(at(font, '—')).toBe(1000);
    expect(at(font, '·')).toBe(278);
    expect(at(font, '0')).toBe(556);
  }
  // Wide enough for the € Apple's viewers draw (it overlapped the next digit at 556).
  expect(at(w.Helvetica, '€')).toBe(750);
  expect(at(w['Helvetica-Bold'], '€')).toBe(800);
  expect(at(w.Helvetica, '“')).toBe(333);
  expect(at(w['Helvetica-Bold'], '“')).toBe(500);
};

describe('WinAnsi widths (simulator gate 12-18 #2)', () => {
  it('characters above ASCII are measured by their own width', () => {
    expect(textWidth(toWinAnsi('€300'), 10)).toBeCloseTo(24.18);
    expect(textWidth(toWinAnsi('·'), 10)).toBeCloseTo(2.78);
    expect(textWidth(toWinAnsi('—'), 10, true)).toBeCloseTo(10);
    expect(textWidth(toWinAnsi('ñ'), 10, true)).toBeCloseTo(6.11);
    expect(textWidth(toWinAnsi('Æ'), 10)).toBeCloseTo(10);
  });

  it('the statement PDF declares the widths of both fonts', () => {
    const rows = [{ eventId: 'e', title: 'Paris Jazz Weekend', date: '2026-11-25', venue: null, fee: 300, paidAt: null, method: null, paidOn: null, note: null, currency: 'EUR' }];
    checkFonts(text(buildStatementPdfBytes({ bandName: 'Velvet Static', musician: 'Leo M.', from: '2026-01-01', to: '2026-12-31', rows, today: '2026-11-16', formatMoney: (n) => `$${n}` })));
  });

  it('the invoice PDF declares the widths of both fonts', () => {
    const balance: ClientBalance = {
      v: 1, currency: 'EUR', total: 3000, received: [], other: 0, amount: 3000, amountLabel: '€3,000.00', dueDate: '2026-12-20',
      reference: 'Q-2026-0021 · Balance', bank: [], stripeUrl: null, cash: null, note: null,
      invoice: { year: 2026, seq: 21, issuedOn: '2026-12-01', payer: { name: 'Claire Martin', company: null, email: null } },
    } as unknown as ClientBalance;
    checkFonts(text(buildInvoicePdfBytes({ kind: 'invoice', bandName: 'Velvet Static', balance, eventTitle: 'Paris Jazz Weekend', eventDate: '2026-11-25', venue: null, now: new Date(2026, 11, 1) })));
  });

  it('the contract PDF declares the widths of both fonts', () => {
    const bytes = buildContractPdfBytes(
      { id: 'c-1', band_id: 'b1', type: 'contract', title: 'Paris Jazz Weekend', status: 'draft', content: 'Fee: €3,000 — paid on the night.' } as never,
      { lang: 'en', bandName: 'Velvet Static' },
    );
    checkFonts(text(bytes));
  });
});
