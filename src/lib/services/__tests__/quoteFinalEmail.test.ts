/**
 * Point 8 (owner, 12-15: "choice = acceptance"): once the client chose an
 * option and accepted it, the server (245) dispatches "quote_final" and
 * send-email mails the client the final quote: it names the option, says
 * the quote is confirmed, points to the page for the deposit, in all six
 * languages. Only the server can send it, once per final version.
 */
import { describe, expect, it } from 'vitest';
import { QUOTE_EMAIL_STRINGS, quoteEmailVars } from '../../../../supabase/functions/_shared/quote-email-strings';
import { renderEmail } from '../../../../supabase/functions/_shared/email-templates';

const RAW = import.meta.glob('../../../../supabase/functions/send-email/index.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const input = {
  kind: 'final' as const,
  lang: 'en' as const,
  band: 'The Night Shift',
  ref: 'Q-2026-0042',
  event: 'Rooftop wedding',
  date: 'June 12, 2027',
  total: '$4,158',
  clientName: 'Emma',
  to: 'emma.carter@example.com',
  url: 'https://app.bandwith.fun/quote.html?t=' + 'b'.repeat(64),
  pdfAttached: false,
  deposit: '$1,247.40',
  option: '6pc Lineup',
};

describe('the final quote email (point 8)', () => {
  it('names the option, says the quote is confirmed and where to pay the deposit', () => {
    const vars = quoteEmailVars(input);
    expect(vars.Subject).toBe('The Night Shift — Your final quote Q-2026-0042');
    expect(vars.Intro).toContain('You chose 6pc Lineup');
    expect(vars.Headline).toMatch(/confirmed/);
    expect(vars.NoteText).toContain('$1,247.40');
    expect(vars.NoteText).not.toContain('After you accept');
    const { html } = renderEmail('quote-link', vars);
    expect(html).toContain('6pc Lineup');
    expect(html).toContain('$4,158');
  });

  it('exists in every language, with the option in it', () => {
    for (const [lang, s] of Object.entries(QUOTE_EMAIL_STRINGS)) {
      for (const k of ['subject', 'preheader', 'headline', 'intro'] as const) expect(s[k].final, `${lang}.${k}`).toBeTruthy();
      expect(s.intro.final, lang).toContain('{option}');
      expect(s.noteFinal, lang).toContain('{band}');
      expect(s.depositNoteFinal, lang).toContain('{deposit}');
      const vars = quoteEmailVars({ ...input, lang: lang as typeof input.lang });
      expect(vars.Intro, lang).toContain('6pc Lineup');
      expect(vars.Subject, lang).not.toMatch(/\{\w+\}/);
    }
  });

  it('send-email sends it for the server only, once per final version, to the link recipient', () => {
    const src = Object.values(RAW)[0];
    expect(src).toMatch(/\(type as string\) === "quote_final"/);
    const fn = src.slice(src.indexOf('async function sendQuoteFinalEmail'), src.indexOf('async function sendQuoteBalanceEmail'));
    expect(fn).toMatch(/caller\.kind !== "service"/);
    expect(fn).toMatch(/link\.accepted_version !== version/);
    expect(fn).toMatch(/recipient_email/);
    expect(fn).toMatch(/quoteEmailIdempotencyKey\(link\.id, `final-v\$\{version\}`\)/);
  });
});

// Codex audit 12-17 (01 #13): choosing an option clears the accepted PDF (245),
// so the final email can't say a PDF is ready to download. It says the page
// has the final quote and can save it as a PDF (the page's Save as PDF).
describe('the final quote email: no PDF promised', () => {
  it.each(['en', 'it', 'es', 'fr', 'de', 'pt'] as const)('%s', (lang) => {
    const vars = quoteEmailVars({ ...input, lang });
    const s = QUOTE_EMAIL_STRINGS[lang];
    expect(vars.PdfText).not.toBe(s.pdfOnPage);
    expect(vars.PdfText).toBe(s.pdfFinal);
  });
  it('a quote that is not final keeps its words', () => {
    expect(quoteEmailVars({ ...input, kind: 'sent' as never }).PdfText).toBe(QUOTE_EMAIL_STRINGS.en.pdfOnPage);
  });
});
