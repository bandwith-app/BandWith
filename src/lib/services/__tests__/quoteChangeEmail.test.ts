/** The review of 352: the email of a change put the total proposed next to the balance of the one accepted, and offered both to be accepted again. */
import { describe, expect, it, vi } from 'vitest';
import { quoteEmailAbout, quoteEmailUnread, quoteEmailVars, type QuoteEmailLang } from '../../../../supabase/functions/_shared/quote-email-strings';
import { renderEmail } from '../../../../supabase/functions/_shared/email-templates';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
import { QUOTE_EMAIL_NOT_SENT } from '../quoteLinks';

const RAW = import.meta.glob('../../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
const quote = (total: number) => ({ total, totalLabel: `$${total}`, currency: 'USD', deposit: { percent: 30, amount: total * 0.3 } });
const view = (over: object = {}) => ({
  status: 'accepted', quote: quote(4700), balance: null, balance_paid: false, deposit_paid: true, deposit_paid_amount: 1410, deposit_paid_currency: 'USD', change: { status: 'asked', version: 2, quote: quote(5200) }, ...over,
});
const email = (v: object, lang: QuoteEmailLang = 'en', deposit = '') => {
  const a = quoteEmailAbout('updated', true, quote(5200), v);
  return quoteEmailVars({
    kind: a.kind, agreed: a.agreed, lang, band: 'Velvet Static', ref: 'Q-1', event: 'Patel wedding', date: '', total: String(a.snapshot.totalLabel), clientName: 'Nora', to: 'nora@example.com', url: 'https://example.com/q',
    pdfAttached: false, deposit, moneyIn: a.moneyIn === 'unsaid' ? null : a.moneyIn,
  });
};

describe('the email about an accepted quote', () => {
  it.each(LANGS)('a change: asks yes or no, says what stays with a no, and only the change’s numbers (%s)', (lang) => {
    const v = email(view(), lang);
    expect(v.Total).toBe('$5200');
    expect(v.StepLast.replace(/\D/g, '')).toBe('3790');
    expect(v.StepDepositNote.replace(/\D/g, '')).toBe('14105200');
    // The accepted total is only in what stays if they say no.
    expect(v.NoteText).toContain('$4700');
    expect(JSON.stringify({ ...v, NoteText: '' })).not.toMatch(/4[.,\s]?700|3[.,\s]?290/);
    const html = renderEmail('quote-link', v).html;
    expect(html).not.toMatch(/undefined|NaN|\{\{|\{\w+\}/);
  });
  it('nothing in yet: the deposit is the change’s, once they say yes', () => {
    expect(email(view({ deposit_paid: false, deposit_paid_amount: null }), 'en', '$1,560').NoteText).toBe('If you say yes, the deposit that confirms the date is $1,560. The page then shows how to pay it.\nThe quote stays as you accepted it: $4700.');
  });
  it.each(LANGS)('no change waiting: the quote they accepted, never "after you accept" (%s)', (lang) => {
    const kept = view({ change: null, deposit_paid: false, deposit_paid_amount: null });
    const [yes, before] = [email(kept, lang, '$1,410'), quoteEmailVars({ kind: 'updated', lang, band: 'Velvet Static', ref: 'Q-1', event: 'Patel wedding', date: '', total: '', clientName: '', to: '', url: '', pdfAttached: false, deposit: '$1,410' })];
    expect(yes.Total).toBe('$4700');
    expect(yes.NoteText).toContain('$1,410');
    for (const k of ['NoteText', 'Intro', 'Subject', 'StepAcceptNote'] as const) expect(yes[k], k).not.toBe(before[k]);
  });
  it('an answer to a message, and a quote not accepted yet, stay as they were', () => {
    expect(quoteEmailAbout('reply', true, quote(5200), view())).toMatchObject({ kind: 'reply', moneyIn: null });
    expect(quoteEmailAbout('reminder', false, quote(5200), null)).toMatchObject({ kind: 'reminder', snapshot: { total: 5200 }, moneyIn: null });
  });
  it('the page can’t be read: no email about an accepted quote; any other goes as before', () => {
    // As send-email reads it: an error leaves no data.
    expect([null, undefined, {}].map((v) => quoteEmailUnread('updated', true, v))).toEqual([true, true, true]);
    expect([quoteEmailUnread('updated', true, view()), quoteEmailUnread('reminder', true, view({ change: null })), quoteEmailUnread('reply', true, null), quoteEmailUnread('sent', false, null)]).toEqual([false, false, false, false]);
    const src = Object.values(RAW)[0];
    const refuse = src.slice(src.indexOf('if (quoteEmailUnread(kind, link.status === "accepted", view)) {'));
    expect(refuse.slice(0, 200)).toContain('code: "not_sent"');
    // Before anything is written or sent: the app takes the send back and says it didn't go.
    expect(src.indexOf('quoteEmailUnread(kind')).toBeLessThan(src.indexOf('quoteEmailAbout(kind'));
    expect(QUOTE_EMAIL_NOT_SENT.has('not_sent')).toBe(true);
  });
  it('send-email takes its words and its numbers from there', () => {
    const src = Object.values(RAW)[0];
    expect(src).toContain('quoteEmailAbout(kind, link.status === "accepted", link.snapshot ?? {}, view)');
    expect(src).toContain('const snap = about.snapshot;');
    expect(src).toContain('kind: about.kind,');
    // In the language of their page, whatever the app that sends it says (4-V, V2).
    const from = src.indexOf('quoteEmailAbout(kind');
    expect(src.slice(0, from).split('const lang = ').pop()!.split(';')[0]).toBe('pickQuoteEmailLang(link.lang)');
    expect(src.slice(from, src.indexOf('kind: about.kind,') + 200)).toMatch(/\blang,/);
  });
});
