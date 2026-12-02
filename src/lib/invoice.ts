/**
 * Numbered invoice and receipt for the final balance (plan F5, decision D6,
 * migration 211).
 *
 * The balance request of an accepted quote is a numbered document: its own
 * series per band and year, an issue date, who pays. In English it is an
 * "Invoice" (INV-2026-014) and, once the band marks it paid, a "Receipt"
 * (RCPT-2026-014, the same number). In Italian it stays a "Richiesta di
 * saldo" / "Ricevuta" with the bare number, and where a fiscal invoice
 * exists (Italy) the document says it is not one.
 *
 * The number is given by the server (bw_quote_invoice_assign), once per
 * quote; the app only prints it. Everything here is pure.
 */
import type { ClientInvoice } from '@/quote/types';

export type InvoiceKind = 'invoice' | 'receipt';

/** What bw_quote_invoice_assign returns. */
export interface AssignedInvoice {
  year: number;
  seq: number;
  /** YYYY-MM-DD */
  issuedOn: string;
}

/**
 * Countries where an "invoice" is a fiscal document BandWith does not issue
 * (decision D6, 2026-12-01: Italy). The balance request says so there.
 */
export const FISCAL_INVOICE_COUNTRIES: readonly string[] = ['IT'];

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const isSeq = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const isYear = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 2000 && v <= 2999;

/** "2026-014": the year and the number in the band's series, three digits at least. */
export const invoiceSeries = (inv: { year: number; seq: number }): string => `${inv.year}-${String(inv.seq).padStart(3, '0')}`;

/**
 * The number as printed: "INV-2026-014" / "RCPT-2026-014" in English, the
 * bare series elsewhere (the document's name says what it is). Null until
 * the server gave a number.
 */
export function invoiceNumber(kind: InvoiceKind, inv: Pick<ClientInvoice, 'year' | 'seq'> | null | undefined, lang: string): string | null {
  if (!inv || !isYear(inv.year) || !isSeq(inv.seq)) return null;
  const series = invoiceSeries({ year: inv.year, seq: inv.seq });
  if (lang !== 'en') return series;
  return `${kind === 'receipt' ? 'RCPT' : 'INV'}-${series}`;
}

/** The document says "not a fiscal invoice": a band invoicing from Italy, or an Italian document. */
export const invoiceNotFiscal = (country: string | null | undefined, lang: string): boolean =>
  lang === 'it' || FISCAL_INVOICE_COUNTRIES.includes(String(country ?? '').trim().toUpperCase());

const clip = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/**
 * The invoice block of the balance the client sees. `assigned` null: no
 * number yet (the admin's preview, a database before 211); then the issue
 * date is `today`, when given.
 */
export function buildClientInvoice(
  assigned: AssignedInvoice | null | undefined,
  quote: { clientName?: string | null; clientCompany?: string | null; clientEmail?: string | null },
  opts: { country?: string | null; lang: string; today?: string | null },
): ClientInvoice {
  const out: ClientInvoice = {};
  if (assigned && isYear(assigned.year) && isSeq(assigned.seq)) {
    out.year = assigned.year;
    out.seq = assigned.seq;
    if (YMD.test(assigned.issuedOn)) out.issuedOn = assigned.issuedOn;
  } else if (opts.today && YMD.test(opts.today)) {
    out.issuedOn = opts.today;
  }
  // The wizard saves an empty name as "Client": that is no name.
  const rawName = clip(quote.clientName, 120);
  const name = rawName.toLowerCase() === 'client' ? '' : rawName;
  const company = clip(quote.clientCompany, 120);
  const email = clip(quote.clientEmail, 200);
  if (name || company) {
    out.payer = { name: name || company, ...(name && company ? { company } : {}), ...(email ? { email } : {}) };
  }
  if (invoiceNotFiscal(opts.country, opts.lang)) out.notFiscal = true;
  return out;
}

/** A stored block, read defensively (the page and the PDF print only this). Null when nothing usable is left. */
export function readClientInvoice(raw: unknown): ClientInvoice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: ClientInvoice = {};
  if (isYear(r.year) && isSeq(r.seq)) {
    out.year = r.year;
    out.seq = r.seq;
  }
  if (typeof r.issuedOn === 'string' && YMD.test(r.issuedOn)) out.issuedOn = r.issuedOn;
  const p = r.payer as Record<string, unknown> | null | undefined;
  if (p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim()) {
    const company = clip(p.company, 120);
    const email = clip(p.email, 200);
    out.payer = { name: clip(p.name, 120), ...(company ? { company } : {}), ...(email ? { email } : {}) };
  }
  if (r.notFiscal === true) out.notFiscal = true;
  return Object.keys(out).length ? out : null;
}
