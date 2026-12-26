/**
 * Plan F3: the statement PDF of one musician for a period: gigs, date, fee,
 * paid or due, method, paid date, totals paid and due.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { buildStatementPdfBytes, statementFileName } from '../statementPdf';
import { textWidth } from '../contracts';
import { loadLocale } from '@/lib/i18n';
import type { StatementRow } from '@/lib/payouts';

const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const rows: StatementRow[] = [
  { eventId: 'a', title: 'Summer Fest Opening', date: '2026-07-04', venue: 'Riverside Bandshell', fee: 200, paidAt: '2026-07-06T10:00:00Z', method: 'zelle', paidOn: '2026-07-06', note: 'Sent after the gig' },
  { eventId: 'b', title: 'Private party (Montauk)', date: '2026-11-12', venue: 'Dune House', fee: 250.5, paidAt: null, method: null, paidOn: null, note: null },
  { eventId: 'c', title: 'Hudson Valley Wedding', date: '2026-12-06', venue: 'Glenwood Manor', fee: 250, paidAt: null, method: null, paidOn: null, note: null },
];
const input = {
  bandName: 'The Night Owls',
  musician: 'Marta C.',
  from: '2026-01-01',
  to: '2026-12-31',
  rows,
  today: '2026-12-01',
  formatMoney: money,
  now: new Date(2026, 11, 1, 12, 0),
};

describe('statement PDF', () => {
  beforeAll(() => loadLocale('it'));

  it('is a PDF with the musician, the band, the period and every gig', () => {
    const out = text(buildStatementPdfBytes(input));
    expect(out.startsWith('%PDF-1.4')).toBe(true);
    expect(out.trimEnd().endsWith('%%EOF')).toBe(true);
    for (const s of ['Marta C.', 'THE NIGHT OWLS', 'PAYOUT STATEMENT', 'Jan 1, 2026', 'Dec 31, 2026', 'Summer Fest Opening', 'Riverside Bandshell', 'Hudson Valley Wedding'])
      expect(out).toContain(s);
    // Parentheses are escaped in PDF strings.
    expect(out).toContain('Private party \\(Montauk\\)');
  });

  it('the names are whole, money given back has its minus first, and the last page is never only the closing words', () => {
    const title = 'Rooftop Session: the long night of brass, strings and ballads for two families';
    const many = Array.from({ length: 40 }, (_, i) => ({ ...rows[1], eventId: `m${i}`, title: i % 9 ? 'Late Bus Home' : title, fee: i === 3 ? -80 : 200, currency: 'EUR' }));
    for (let n = 1; n <= many.length; n++) {
      const out = text(buildStatementPdfBytes({ ...input, rows: many.slice(0, n) }));
      const last = out.split('endstream').filter((x) => x.includes(' Tj')).pop()!;
      expect(last, `${n} gigs`).toMatch(/\((Late Bus Home|and ballads for two|two families|families)\) Tj/);
    }
    const later = text(buildStatementPdfBytes({ ...input, rows: many, musician: 'Lena Alexandra Whitfield-Calloway von Hohenstein of the Hudson River Brass' })).split('endstream').filter((x) => x.includes(' Tj'));
    expect(later[1]).toMatch(/\x85 \xb7 [^()]*20\d\d\) Tj/);
    const out = text(buildStatementPdfBytes({ ...input, rows: many.slice(0, 5) }));
    expect(out).toContain('(-\x80');
    expect(out).not.toContain('\x85');
  });

  it('each gig: fee, paid or due, method and paid date, the note', () => {
    const out = text(buildStatementPdfBytes(input));
    expect(out).toContain('Jul 4, 2026');
    expect(out).toContain('$200.00');
    expect(out).toContain('Zelle');
    expect(out).toContain('Jul 6, 2026');
    expect(out).toContain('Sent after the gig');
    expect(out).toContain('(Owed) Tj');
    expect(out).toContain('(Coming up) Tj');
  });

  it('a payout an admin closed after 30 days is never in “Received”, and the paper says who closed it', () => {
    const closed = { ...rows[0], receivedAt: '2026-08-10T10:00:00Z', closedByAdmin: true };
    const out = text(buildStatementPdfBytes({ ...input, rows: [closed, rows[1]] }));
    expect(out).toContain('(Closed) Tj');
    expect(out).not.toContain('(Received) Tj');
    expect(out).toMatch(/\(Closed by an admin, without .{1,8}Received/);
    expect(out).toMatch(/\(RECEIVED\) Tj[\s\S]{0,200}\(\$0\.00\) Tj/);
    expect(out).toContain('($200.00 closed by the admin) Tj');
    expect(text(buildStatementPdfBytes(input))).not.toContain('closed by the admin');
    // Only on that gig: a payout the musician confirmed has no such line.
    expect(text(buildStatementPdfBytes({ ...input, rows: [{ ...rows[0], receivedAt: '2026-07-07T10:00:00Z' }] }))).not.toContain('Closed by an admin');
  });

  it('"Sent, not received yet" keeps to its column: never printed over how it was sent', async () => {
    await loadLocale('de');
    for (const lang of ['en', 'de', 'it'] as const) {
      const sent = { ...rows[0], receivedAt: null };
      const closed = { ...rows[0], receivedAt: '2026-08-10T10:00:00Z', closedByAdmin: true };
      const out = text(buildStatementPdfBytes({ ...input, lang, rows: [sent, closed] }));
      // Everything printed from the status column's left edge (56 + 320) ends before the next one (56 + 384).
      const at = [...out.matchAll(/\/(F[12]) ([\d.]+) Tf [\d.]+ g 376 [\d.]+ Td \((.*)\) Tj/g)];
      expect(at.length).toBeGreaterThan(3);
      for (const [, font, size, words] of at) expect(textWidth(words, Number(size), font === 'F2'), `${lang}: ${words}`).toBeLessThanOrEqual(60);
    }
  });

  it('the totals’ names never touch each other, German too', async () => {
    await loadLocale('de');
    const out = text(buildStatementPdfBytes({ ...input, lang: 'de', rows: [{ ...rows[0], receivedAt: null }] }));
    const label = out.match(/\/F2 ([\d.]+) Tf [\d.]+ g [\d.]+ [\d.]+ Td \(NOCH NICHT ERHALTEN\) Tj/)!;
    // Five totals across the page between its margins.
    expect(textWidth('NOCH NICHT ERHALTEN', Number(label[1]), true)).toBeLessThanOrEqual((595.28 - 112) / 5 - 9);
  });

  it('totals paid and due, to the cent', () => {
    const out = text(buildStatementPdfBytes(input));
    expect(out).toMatch(/\(RECEIVED\) Tj[\s\S]*\(\$200\.00\) Tj/);
    expect(out).toMatch(/\(OWED\) Tj[\s\S]*\(\$250\.50\) Tj/);
    expect(out).toMatch(/\(COMING UP\) Tj[\s\S]*\(\$250\.00\) Tj/);
    expect(out).toContain('not a tax form');
  });

  it('a gig with no fee says so, and one cancelled after it was paid says it was canceled', () => {
    const out = text(buildStatementPdfBytes({ ...input, rows: [{ ...rows[0], cancelled: true }, { ...rows[1], fee: 0 }] }));
    expect(out).toContain('(No fee set) Tj');
    expect(out).toContain('(The gig was canceled) Tj');
  });

  it('no gigs in the period says so', () => {
    const out = text(buildStatementPdfBytes({ ...input, rows: [] }));
    expect(out).toContain('No gigs in this period.');
  });

  it('many gigs run onto more pages, each with a footer', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ ...rows[0], eventId: `g${i}`, title: `Gig ${i + 1}` }));
    const out = text(buildStatementPdfBytes({ ...input, rows: many }));
    const total = Number(/Page 1 of (\d+)/.exec(out)?.[1]);
    expect(total).toBeGreaterThan(1);
    expect(out).toContain(`Page ${total} of ${total}`);
    expect(out).toContain('Gig 60');
    // Later pages repeat whose statement it is and the column heads.
    expect(out.match(/\(DATE\) Tj/g)).toHaveLength(total);
  });

  it('in the language asked for', () => {
    const out = text(buildStatementPdfBytes({ ...input, lang: 'it' }));
    expect(out).toContain('ESTRATTO COMPENSI');
    expect(out).toContain('Da ricevere');
    expect(out).not.toContain('PAYOUT STATEMENT');
  });

  it('names the file after the musician and the period', () => {
    expect(statementFileName('Marta C.', '2026-01-01', '2026-12-31')).toBe('Statement_Marta_C_2026.pdf');
    expect(statementFileName('Marta C.', '2026-03-01', '2026-05-31')).toBe('Statement_Marta_C_2026-03-01_2026-05-31.pdf');
  });
});

describe('statement PDF: every language has its words', () => {
  it.each(['it', 'es', 'fr', 'de', 'pt'] as const)('%s', async (lang) => {
    await loadLocale(lang);
    const en = text(buildStatementPdfBytes(input));
    const out = text(buildStatementPdfBytes({ ...input, lang }));
    expect(out).not.toContain('PAYOUT STATEMENT');
    expect(out).not.toContain('(Owed) Tj');
    expect(out).not.toContain('not a tax form');
    expect(out).not.toContain('(COMING UP) Tj');
    // Same gigs, same money.
    for (const s of ['Summer Fest Opening', '$200.00', '$250.50', 'Zelle']) expect(out).toContain(s);
    expect(out).not.toBe(en);
  });
});

// Final total audit #4: a € gig and a $ gig are two totals on paper too.
describe('statement PDF in two currencies', () => {
  it('totals and fees in each gig’s own currency, never added up', () => {
    const mixed: StatementRow[] = [
      { ...rows[0], eventId: 'e', fee: 300, currency: 'EUR' },
      { ...rows[0], eventId: 'u', fee: 200, currency: 'USD' },
    ];
    const out = text(buildStatementPdfBytes({ ...input, rows: mixed }));
    expect(out).toContain('\x80300');
    expect(out).toContain('$200');
    expect(out).not.toContain('$500');
  });
});

// Codex final F5: a total in two currencies is never cut short ("$200 · €3…").
describe('statement PDF: totals in two currencies are printed whole', () => {
  it('each currency on its own line, no ellipsis', () => {
    const mixed: StatementRow[] = [
      { ...rows[0], eventId: 'u', fee: 200, currency: 'USD' },
      { ...rows[0], eventId: 'e', fee: 300, currency: 'EUR' },
      // Another payout sent and not confirmed: five summary cells.
      { ...rows[0], eventId: 's', fee: 150, currency: 'USD', receivedAt: null },
      { ...rows[1], eventId: 'b', fee: 1200, currency: 'EUR', date: '2026-12-20' },
      { ...rows[1], eventId: 'c', fee: 1100, currency: 'USD', date: '2026-12-21' },
    ];
    const out = text(buildStatementPdfBytes({ ...input, rows: mixed }));
    expect(out).not.toContain('\x85');
    for (const amount of ['($200) Tj', '(\x80300) Tj', '(\x801,200) Tj', '($1,100) Tj']) expect(out).toContain(amount);
  });
});
