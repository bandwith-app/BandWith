/**
 * Payout statement of one musician for a period (plan F3): every gig with
 * its date, fee, received or owed, method and paid date, then the totals.
 *
 * Written like the contract and rider PDF (contracts.ts): plain PDF text in
 * Helvetica, no library, works offline. Only rows the caller may see reach
 * it (bw_member_statement: an admin any musician, a member themselves).
 */
import { readable } from '@/lib/fileName';
import { getLocale, intlLocale, loadLocale, translate, type Locale } from '@/lib/i18n';
import { dayIn } from '@/lib/dayName';
import { moneyByCurrency, moneyIn, statementStatus, statementTotals, statementTotalsByCurrency, payoutDay, type FormatMoney, type PayoutMethod, type StatementRow, type StatementStatus } from '@/lib/payouts';
import { anyCents } from '@/lib/moneyTogether';
import { helveticaFontObject, pdfString, textOp, textWidth, toWinAnsi, wrapText } from './contracts';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56;
const CONTENT_W = PAGE_W - MARGIN * 2;

// Columns (x from the left margin): date, gig, fee (right edge), status, paid.
const COL_GIG = 76;
const COL_FEE_RIGHT = 306;
const COL_STATUS = 320;
const COL_PAID = 384;

export interface StatementPdfInput {
  bandName?: string | null;
  musician: string;
  /** Period, YYYY-MM-DD. */
  from: string;
  to: string;
  rows: StatementRow[];
  /** The reader's local day: unpaid gigs before it are due, later ones coming up. */
  today: string;
  formatMoney: FormatMoney;
  lang?: Locale;
  /** Generation date (tests pass a fixed one). */
  now?: Date;
  /** "Generated with BandWith" in the footer (default); off once the plan includes branding. */
  bandWith?: boolean;
}

/** Method names as printed (brand names stay as they are). */
export const payoutMethodLabels = (tr: (s: string, vars?: Record<string, string | number>) => string): Record<PayoutMethod, string> => ({
  zelle: 'Zelle',
  venmo: 'Venmo',
  paypal: 'PayPal',
  cash: tr('Cash'),
  check: tr('Check', { context: 'payment' }),
  bank: tr('Bank transfer'),
  cashapp: 'Cash App',
  revolut: 'Revolut',
  wise: 'Wise',
  upi: 'UPI',
  bizum: 'Bizum',
  satispay: 'Satispay',
  interac: 'Interac',
  payid: 'PayID',
  other: tr('Other'),
});

const n = (v: number) => (Math.round(v * 100) / 100).toString();
/** WinAnsi, with the thin and non-breaking spaces some locales put in numbers as plain ones. */
const w = (s: string) => toWinAnsi(s.replace(/−/g, '-').replace(/[    ]/g, ' '));

/** Builds the PDF bytes. */
export const buildStatementPdfBytes = (input: StatementPdfInput): Uint8Array => {
  const lang = input.lang ?? 'en';
  const now = input.now ?? new Date();
  const tr = (source: string, vars?: Record<string, string | number>) => translate(lang, source, vars);
  const tag = intlLocale(lang);
  const date = (isoDay?: string | null) => {
    if (!isoDay) return '';
    const [y, m, d] = isoDay.split('-').map(Number);
    return dayIn(tag, new Date(y, (m || 1) - 1, d || 1), { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const methods = payoutMethodLabels(tr);
  const statusWord: Record<StatementStatus, string> = { paid: tr('Received'), sent: tr('Sent, not received yet'), due: tr('Owed', { context: 'payout' }), upcoming: tr('Coming up') };
  const totals = statementTotals(input.rows, input.today);
  // Final total audit #4: totals per currency, each fee in its gig's currency.
  const byCurrency = statementTotalsByCurrency(input.rows, input.today);
  // F2: the fees and the totals under them, all with cents when one has some.
  const cents = anyCents(input.rows.map((r) => r.fee));
  const sum = (pick: (x: typeof totals) => number) => moneyByCurrency(byCurrency, pick, input.formatMoney, tag, cents);
  const kind = w(tr('PAYOUT STATEMENT'));
  const band = w((input.bandName || '').toUpperCase());
  const period = w(`${date(input.from)} – ${date(input.to)}`);

  const pages: string[][] = [];
  let ops: string[] = [];
  let y = PAGE_H - MARGIN;

  const textAt = (s: string, x: number, at: number, size: number, bold = false, gray = 0) => {
    if (s) ops.push(textOp(s, x, at, size, bold, gray));
  };
  const text = (s: string, x: number, size: number, bold = false, gray = 0) => textAt(s, x, y, size, bold, gray);
  const right = (s: string, edge: number, size: number, bold = false, gray = 0) => text(s, edge - textWidth(s, size, bold), size, bold, gray);
  const rule = (gray = 0.82) => ops.push(`${gray} G 0.75 w ${n(MARGIN)} ${n(y)} m ${n(PAGE_W - MARGIN)} ${n(y)} l S`);
  const fit = (s: string, size: number, maxW: number, bold = false) => {
    if (textWidth(s, size, bold) <= maxW) return s;
    let cut = s.length;
    while (cut > 1 && textWidth(`${s.slice(0, cut)}\x85`, size, bold) > maxW) cut--;
    return `${s.slice(0, cut).trimEnd()}\x85`;
  };

  const tableHead = () => {
    text(w(tr('DATE')), MARGIN, 8, true, 0.45);
    text(w(tr('GIG')), MARGIN + COL_GIG, 8, true, 0.45);
    right(w(tr('FEE')), MARGIN + COL_FEE_RIGHT, 8, true, 0.45);
    text(w(tr('STATUS')), MARGIN + COL_STATUS, 8, true, 0.45);
    text(w(tr('SENT', { context: 'payout' })), MARGIN + COL_PAID, 8, true, 0.45);
    y -= 8;
    rule(0.6);
    y -= 18;
  };
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = PAGE_H - MARGIN;
    if (pages.length > 1) {
      // Later pages say whose statement they belong to.
      const kw = textWidth(kind, 8, true);
      // The period is whole: a long name gives way.
      const when = w(' · ') + period;
      text(fit(w(input.musician), 8, CONTENT_W - kw - 16 - textWidth(when, 8, true), true) + when, MARGIN, 8, true, 0.45);
      text(kind, PAGE_W - MARGIN - kw, 8, true, 0.45);
      y -= 9;
      rule(0.85);
      y -= 26;
      tableHead();
    }
  };
  /** The writable area ends above the footer. */
  const ensure = (height: number) => {
    if (y - height < MARGIN + 28) newPage();
  };

  newPage();

  // Header: band + document kind, then the musician and the period.
  const kindW = textWidth(kind, 10, true);
  text(kind, PAGE_W - MARGIN - kindW, 10, true, 0.35);
  wrapText(band, 10, CONTENT_W - kindW - 16, true).forEach((line, i) => {
    if (i) y -= 13;
    text(line, MARGIN, 10, true, 0.35);
  });
  y -= 34;
  for (const line of wrapText(w(input.musician), 24, CONTENT_W, true)) {
    text(line, MARGIN, 24, true);
    y -= 30;
  }
  text(period, MARGIN, 11, false, 0.35);
  y -= 30;

  // Totals: gigs, received, owed, coming up.
  const cells: [string, string][] = [
    [tr('GIGS'), String(totals.gigs)],
    [tr('RECEIVED', { context: 'payout' }), sum((x) => x.paid)],
    // Sent by the band, not confirmed by the musician (221): only when there is some.
    ...(totals.sent > 0 ? ([[tr('NOT RECEIVED YET'), sum((x) => x.sent)]] as [string, string][]) : []),
    [tr('OWED', { context: 'payout' }), sum((x) => x.due)],
    [tr('COMING UP'), sum((x) => x.upcoming)],
  ];
  const cellW = CONTENT_W / cells.length;
  // Codex final F5: an amount is never cut short. One line per currency, set
  // smaller only when a line would not fit its cell.
  const valueLines = cells.map(([, value]) => value.split(' · ').map((part) => w(part)));
  const lineGap = 19;
  // One size for the names, smaller when the longest would touch the next one (German).
  const labelSize = Math.min(8, ...cells.map(([label]) => (8 * (cellW - 10)) / Math.max(textWidth(w(label), 8, true), 1)));
  cells.forEach(([label], i) => {
    const x = MARGIN + i * cellW;
    textAt(w(label), x, y, labelSize, true, 0.45);
    valueLines[i].forEach((line, k) => {
      const size = Math.min(16, (16 * (cellW - 10)) / Math.max(textWidth(line, 16, true), 1));
      textAt(line, x, y - 20 - k * lineGap, size, true);
    });
  });
  y -= 46 + (Math.max(...valueLines.map((l) => l.length)) - 1) * lineGap;
  // "Received" is only what the musician confirmed: what an admin closed is said under it.
  if (totals.closed > 0) {
    y += 10;
    for (const line of wrapText(w(tr('{amount} closed by the admin', { amount: sum((x) => x.closed) })), 9.5, CONTENT_W)) {
      text(line, MARGIN, 9.5, false, 0.35);
      y -= 12;
    }
    y -= 16;
  }

  const about = wrapText(w(tr('This statement lists the payouts the band recorded in BandWith. It is not a tax form.')), 8.5, CONTENT_W);
  const aboutH = about.length * 12 + 8;
  if (input.rows.length === 0) {
    rule();
    y -= 24;
    text(w(tr('No gigs in this period.')), MARGIN, 11, false, 0.35);
    y -= 20;
  } else {
    tableHead();
    for (const [at, r] of input.rows.entries()) {
      const status = statementStatus(r, input.today);
      const noteLines = r.note ? wrapText(w(r.note), 8, COL_FEE_RIGHT - COL_GIG - 70).slice(0, 2) : [];
      // Closed by an admin after 30 days with no "Received" (221): paid, and on record as such.
      if (status === 'paid' && r.closedByAdmin) noteLines.push(...wrapText(w(tr('Closed by an admin, without “Received”')), 8, COL_FEE_RIGHT - COL_GIG - 70));
      // The status keeps to its column, on as many lines as it takes: "Sent, not received yet" was printed over how it was sent.
      const word = w(status === 'paid' && r.closedByAdmin ? tr('Closed', { context: 'payout' }) : statusWord[status]);
      const strong = status !== 'upcoming';
      const statusW = COL_PAID - COL_STATUS - 6;
      const statusSize = Math.min(9.5, ...word.split(' ').map((x) => (9.5 * statusW) / Math.max(textWidth(x, 9.5, strong), 1)));
      const statusLines = wrapText(word, statusSize, statusW, strong);
      // The gig's name and its venue whole, on as many lines as they take.
      const gigW = COL_FEE_RIGHT - COL_GIG - 70;
      const nameLines = wrapText(w(r.title || tr('Untitled')), 10, gigW, true);
      const more = nameLines.length - 1;
      const venueLines = [r.venue, r.cancelled ? tr('The gig was canceled') : null].flatMap((x) => (x ? wrapText(w(x), 8, gigW) : []));
      const under = Math.max(more + venueLines.length + noteLines.length, statusLines.length - 1);
      const height = 16 + under * 11 + 10;
      // The last gig takes the closing words with it: they are never alone on a page.
      ensure(height + (at === input.rows.length - 1 ? aboutH + 12 : 0));
      text(w(date(r.date)), MARGIN, 9.5);
      nameLines.forEach((line, k) => textAt(line, MARGIN + COL_GIG, y - k * 11, 10, true));
      right(w(Math.round((Number(r.fee) || 0) * 100) === 0 ? tr('No fee set') : moneyIn(input.formatMoney, r.currency, tag, cents)(r.fee)), MARGIN + COL_FEE_RIGHT, 10);
      statusLines.forEach((line, k) => textAt(line, MARGIN + COL_STATUS, y - k * 11, statusSize, strong, strong ? 0 : 0.45));
      if (status === 'paid' || status === 'sent') {
        if (r.method) text(w(methods[r.method]), MARGIN + COL_PAID, 9.5);
        // The date under the method (or alone, for a payout marked without one).
        textAt(w(date(payoutDay(r))), MARGIN + COL_PAID, r.method ? y - 11 : y, r.method ? 8 : 9.5, false, r.method ? 0.45 : 0);
      }
      y -= 5;
      y -= 11 * more;
      for (const line of [...venueLines, ...noteLines]) {
        y -= 11;
        text(line, MARGIN + COL_GIG, 8, false, 0.45);
      }
      y -= 11 * (under - more - venueLines.length - noteLines.length) + 11;
      rule(0.9);
      y -= 16;
    }
  }

  // What this paper is, once, after the last gig.
  ensure(aboutH);
  y -= 4;
  for (const line of about) {
    text(line, MARGIN, 8.5, false, 0.45);
    y -= 12;
  }

  // Footer on every page.
  const generated = dayIn(tag, now, { day: 'numeric', month: 'short', year: 'numeric' });
  pages.forEach((p, i) => {
    const left = w(input.bandWith === false ? tr('Generated on {date}', { date: generated }) : tr('Generated with BandWith · {date}', { date: generated }));
    const pageOf = w(tr('Page {page} of {total}', { page: i + 1, total: pages.length }));
    p.push(`BT /F1 8 Tf 0.5 g ${n(MARGIN)} ${n(MARGIN - 20)} Td ${pdfString(left)} Tj ET`);
    p.push(`BT /F1 8 Tf 0.5 g ${n(PAGE_W - MARGIN - textWidth(pageOf, 8))} ${n(MARGIN - 20)} Td ${pdfString(pageOf)} Tj ET`);
  });

  // Assemble: 1 Catalog, 2 Pages, 3 F1, 4 F2, 5 Info, then Page + Contents per page.
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 6 + i * 2);
  const title = w(`${tr('Payout statement')} · ${input.musician}`);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = helveticaFontObject();
  objects[4] = helveticaFontObject(true);
  objects[5] = `<< /Title ${pdfString(title)} /Producer (BandWith) >>`;
  pages.forEach((p, i) => {
    const pageId = pageIds[i];
    const stream = p.join('\n');
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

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

export const buildStatementPdf = (input: StatementPdfInput): Blob =>
  new Blob([buildStatementPdfBytes(input) as BlobPart], { type: 'application/pdf' });

/** In the app's language, once its dictionary is in. */
export const buildStatementPdfReady = async (input: StatementPdfInput): Promise<Blob> => {
  const lang = input.lang ?? getLocale();
  await loadLocale(lang);
  return buildStatementPdf({ ...input, lang });
};

/** "Statement_Marta_C_2026.pdf" for a whole year, else with both dates. */
export const statementFileName = (musician: string, from: string, to: string): string => {
  const who = readable(musician).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Musician';
  const year = from.slice(0, 4);
  const when = from === `${year}-01-01` && to === `${year}-12-31` ? year : `${from}_${to}`;
  return `Statement_${who}_${when}.pdf`;
};
