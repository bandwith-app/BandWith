/**
 * The final balance as a numbered invoice, and its receipt once paid
 * (plan F5, decision D6, migration 211).
 *
 * One page, written like the statement PDF (statementPdf.ts): plain PDF
 * text in Helvetica, no library, works offline. It prints the balance the
 * client was sent (ClientBalance, already in the client's language) and its
 * invoice block: number, issue date, who pays. English says Invoice /
 * Receipt; the other languages keep "balance request" words, and where a
 * fiscal invoice exists (Italy) the page says it is not one.
 * Admins only: the balance comes from quote_links (RLS, 099).
 */
import { getLocale, intlLocale, loadLocale, translate, type Locale } from '@/lib/i18n';
import { dayIn } from '@/lib/dayName';
import { currencySymbol } from '@/lib/currency';
import { formatMoneyExact, roundCents } from '@/lib/services/quoteMath';
import { invoiceNumber, readClientInvoice, type InvoiceKind } from '@/lib/invoice';
import type { ClientBalance, ClientInvoice } from '@/quote/types';
import { helveticaFontObject, pdfString, textOp, textWidth, toWinAnsi, wrapText } from './contracts';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56;
const CONTENT_W = PAGE_W - MARGIN * 2;
const HALF = CONTENT_W / 2;

export interface InvoicePdfInput {
  kind: InvoiceKind;
  bandName?: string | null;
  /** The balance the client was sent, with its invoice block (absent on older ones). */
  balance: ClientBalance;
  eventTitle?: string | null;
  /** YYYY-MM-DD */
  eventDate?: string | null;
  venue?: string | null;
  /** Receipt: when the band recorded the money (ISO or YYYY-MM-DD). */
  paidOn?: string | null;
  /** Receipt: the price and what came in as the gig has them now, when a price or an answer changed them after the balance (receiptMoney). */
  gig?: { price: number; paid: number; currency: string | null } | null;
  lang?: Locale;
  /** Generation date (tests pass a fixed one). */
  now?: Date;
  /** "Generated with BandWith" in the footer (default); off once the plan includes branding. */
  bandWith?: boolean;
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();
/** WinAnsi, with the thin and non-breaking spaces some locales put in numbers as plain ones, and the typographic minus as a hyphen. */
const w = (s: string) => toWinAnsi(s.replace(/[   ]/g, ' ').replace(/−/g, '-'));

/** Builds the PDF bytes. */
export const buildInvoicePdfBytes = (input: InvoicePdfInput): Uint8Array => {
  const lang = input.lang ?? 'en';
  const now = input.now ?? new Date();
  const tr = (source: string, vars?: Record<string, string | number>) => translate(lang, source, vars);
  const tag = intlLocale(lang);
  const date = (v?: string | null) => {
    if (!v) return '';
    const [y, m, d] = v.slice(0, 10).split('-').map(Number);
    return dayIn(tag, new Date(y, (m || 1) - 1, d || 1), { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const b = input.balance;
  const receipt = input.kind === 'receipt';
  const inv: ClientInvoice = readClientInvoice(b.invoice) ?? {};
  const number = invoiceNumber(input.kind, inv, lang);
  const sym = currencySymbol(b.currency);
  const money = (v: number) => formatMoneyExact(v, sym, tag);
  const sentTotal = roundCents(Math.max(0, Number(b.total) || 0));
  // Less than that is on the gig's record: a receipt never says more than came in.
  const less = receipt && input.gig && (!input.gig.currency || input.gig.currency.toUpperCase() === b.currency.toUpperCase()) && input.gig.paid < sentTotal ? input.gig : null;
  const total = less ? roundCents(less.price) : sentTotal;
  const paid = less ? roundCents(less.paid) : sentTotal;
  const due = receipt ? Math.max(0, roundCents(total - paid)) : roundCents(Math.max(0, Number(b.amount) || 0));

  const ops: string[] = [];
  let y = PAGE_H - MARGIN;
  const textAt = (s: string, x: number, at: number, size: number, bold = false, gray = 0) => {
    if (s) ops.push(textOp(s, x, at, size, bold, gray));
  };
  const text = (s: string, x: number, size: number, bold = false, gray = 0) => textAt(s, x, y, size, bold, gray);
  const right = (s: string, size: number, bold = false, gray = 0) => text(s, PAGE_W - MARGIN - textWidth(s, size, bold), size, bold, gray);
  const rule = (gray = 0.82) => ops.push(`${gray} G 0.75 w ${n(MARGIN)} ${n(y)} m ${n(PAGE_W - MARGIN)} ${n(y)} l S`);
  const fit = (s: string, size: number, maxW: number, bold = false) => {
    if (textWidth(s, size, bold) <= maxW) return s;
    let cut = s.length;
    while (cut > 1 && textWidth(`${s.slice(0, cut)}\x85`, size, bold) > maxW) cut--;
    return `${s.slice(0, cut).trimEnd()}\x85`;
  };
  /** The page is one: what would run past the footer is left out. */
  const room = (height: number) => y - height >= MARGIN + 28;

  // Header: band + what this paper is.
  const kind = w(receipt ? tr('RECEIPT') : tr('INVOICE'));
  const kindW = textWidth(kind, 10, true);
  text(kind, PAGE_W - MARGIN - kindW, 10, true, 0.35);
  // Who asks for the money, who pays it and for what: whole, on more lines when long.
  wrapText(w((input.bandName || '').toUpperCase()), 10, CONTENT_W - kindW - 16, true).forEach((line, i) => {
    if (i) y -= 13;
    text(line, MARGIN, 10, true, 0.35);
  });
  y -= 36;
  const title = number
    ? receipt ? tr('Receipt {number}', { number }) : tr('Invoice {number}', { number })
    : receipt ? tr('Receipt') : tr('Invoice');
  for (const line of wrapText(w(title), 22, CONTENT_W, true)) {
    text(line, MARGIN, 22, true);
    y -= 28;
  }
  y -= 6;

  // Issued · due (or paid).
  const facts: [string, string][] = [];
  if (inv.issuedOn) facts.push([tr('ISSUED'), date(inv.issuedOn)]);
  if (receipt) facts.push([tr('PAID'), date(input.paidOn) || '-']);
  else if (b.dueDate) facts.push([tr('DUE', { context: 'invoice' }), date(b.dueDate)]);
  if (b.reference) facts.push([tr('REFERENCE'), b.reference]);
  const cellW = CONTENT_W / Math.max(3, facts.length);
  facts.forEach(([label, value], i) => {
    const x = MARGIN + i * cellW;
    textAt(w(label), x, y, 8, true, 0.45);
    textAt(fit(w(value), 11, cellW - 10, true), x, y - 16, 11, true);
  });
  if (facts.length) y -= 42;
  rule();
  y -= 22;

  // Bill to (left) · for (right).
  const top = y;
  text(w(tr('BILL TO')), MARGIN, 8, true, 0.45);
  y -= 16;
  const payer = inv.payer;
  for (const [line, bold] of [[payer?.name, true], [payer?.company, false], [payer?.email, false]] as [string | undefined, boolean][]) {
    if (!line) continue;
    for (const part of wrapText(w(line), 10.5, HALF - 16, bold)) {
      text(part, MARGIN, 10.5, bold, bold ? 0 : 0.3);
      y -= 14;
    }
  }
  const leftEnd = y;
  y = top;
  text(w(tr('FOR', { context: 'invoice' })), MARGIN + HALF, 8, true, 0.45);
  y -= 16;
  for (const [line, bold] of [[input.eventTitle, true], [date(input.eventDate), false], [input.venue, false]] as [string | null | undefined, boolean][]) {
    if (!line) continue;
    for (const part of wrapText(w(line), 10.5, HALF, bold)) {
      text(part, MARGIN + HALF, 10.5, bold, bold ? 0 : 0.3);
      y -= 14;
    }
  }
  y = Math.min(y, leftEnd) - 14;
  rule();
  y -= 24;

  // The money: agreed total, what was received, what is left.
  const row = (label: string, value: string, bold = false, size = 10.5) => {
    text(fit(w(label), size, CONTENT_W - 140, bold), MARGIN, size, bold);
    right(w(value), size, bold);
    y -= size + 9;
  };
  row(tr('Agreed total'), money(total));
  if (receipt) {
    row(tr('Paid'), `-${money(paid)}`);
  } else {
    for (const r of Array.isArray(b.received) ? b.received : []) {
      const amount = roundCents(Math.max(0, Number(r?.amount) || 0));
      if (amount > 0) row(String(r?.label ?? ''), `-${money(amount)}`);
    }
  }
  y -= 2;
  rule(0.6);
  y -= 22;
  row(tr('Balance due'), money(due), true, 14);
  y -= 10;

  // How to pay (the invoice only): the ways the band picked.
  if (!receipt) {
    const bank = Array.isArray(b.bank) ? b.bank.filter((r) => r && r.label && r.value) : [];
    if ((bank.length || b.stripeUrl || b.cash) && room(40)) {
      rule();
      y -= 22;
      text(w(tr('HOW TO PAY')), MARGIN, 8, true, 0.45);
      y -= 18;
      const pair = (label: string, value: string) => {
        if (!room(14)) return;
        text(fit(w(label), 9.5, 150, false), MARGIN, 9.5, false, 0.35);
        // To be copied as it is: an account's name or a link cut short pays nobody.
        for (const [i, line] of wrapText(w(value), 9.5, CONTENT_W - 160, true).entries()) {
          if (i && !room(14)) break;
          text(line, MARGIN + 160, 9.5, true);
          y -= 15;
        }
      };
      for (const r of bank) pair(r.label, r.value);
      if (bank.length && b.reference) pair(tr('Reference'), b.reference);
      if (b.stripeUrl) pair(tr('Card'), b.stripeUrl);
      if (b.cash) {
        for (const [i, line] of wrapText(w(b.cash), 9.5, CONTENT_W - 160).slice(0, 3).entries()) {
          if (!room(14)) break;
          if (i === 0) text(w(tr('Cash')), MARGIN, 9.5, false, 0.35);
          text(line, MARGIN + 160, 9.5, true);
          y -= 15;
        }
      }
      y -= 6;
    }
  }

  // The band's note.
  if (b.note && room(40)) {
    rule();
    y -= 22;
    text(w(tr('NOTE')), MARGIN, 8, true, 0.45);
    y -= 16;
    for (const line of wrapText(w(b.note), 9.5, CONTENT_W).slice(0, 8)) {
      if (!room(14)) break;
      text(line, MARGIN, 9.5, false, 0.2);
      y -= 13;
    }
    y -= 6;
  }

  // What this paper is not, where a fiscal invoice exists (D6).
  if (inv.notFiscal) {
    const lines = wrapText(w(tr('This document is a payment request, not a fiscal invoice.')), 8.5, CONTENT_W);
    if (room(lines.length * 12 + 8)) {
      y -= 4;
      for (const line of lines) {
        text(line, MARGIN, 8.5, false, 0.45);
        y -= 12;
      }
    }
  }

  // Footer.
  const generated = dayIn(tag, now, { day: 'numeric', month: 'short', year: 'numeric' });
  const left = w(input.bandWith === false ? tr('Generated on {date}', { date: generated }) : tr('Generated with BandWith · {date}', { date: generated }));
  ops.push(`BT /F1 8 Tf 0.5 g ${n(MARGIN)} ${n(MARGIN - 20)} Td ${pdfString(left)} Tj ET`);

  // Assemble: 1 Catalog, 2 Pages, 3 F1, 4 F2, 5 Info, 6 Page, 7 Contents.
  const objects: string[] = [];
  const stream = ops.join('\n');
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Kids [6 0 R] /Count 1 >>';
  objects[3] = helveticaFontObject();
  objects[4] = helveticaFontObject(true);
  objects[5] = `<< /Title ${pdfString(w(title))} /Producer (BandWith) >>`;
  objects[6] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 7 0 R >>`;
  objects[7] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
};

export const buildInvoicePdf = (input: InvoicePdfInput): Blob =>
  new Blob([buildInvoicePdfBytes(input) as BlobPart], { type: 'application/pdf' });

/** In the document's language (the client's), once its dictionary is in. */
export const buildInvoicePdfReady = async (input: InvoicePdfInput): Promise<Blob> => {
  const lang = input.lang ?? getLocale();
  await loadLocale(lang);
  return buildInvoicePdf({ ...input, lang });
};

/** "Invoice_INV-2026-014.pdf"; without a number, after the event. */
export const invoiceFileName = (kind: InvoiceKind, inv: ClientInvoice | null | undefined, eventTitle: string, lang: string): string => {
  const word = kind === 'receipt' ? 'Receipt' : 'Invoice';
  const number = invoiceNumber(kind, inv, lang);
  const what = number ?? (eventTitle.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Balance');
  return `${word}_${what}.pdf`;
};
