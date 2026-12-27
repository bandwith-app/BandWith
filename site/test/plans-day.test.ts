/**
 * January 1, 2027: the paid plans start, Pro is free until March 31 for accounts made before, a founding band is one
 * with a rehearsal or a gig before that day (the rules: pricing.test.ts, terms.test.ts). The site is static, and nobody
 * publishes it at midnight: so no page, question, schema or llms file says something that is true only on one side of
 * that night. It names the day ("from January 1, 2027"), which reads right on December 31 and on January 1 in New York
 * and everywhere else, and nothing on it waits for a script.
 */
import { describe, expect, it } from 'vitest';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { PLANS_START, llmsFullTxt, llmsTxt } from '../tools/seo';
import { LIMITS } from '../src/content/limits';
import { PAGES as CONTENT } from '../src/content/pages';
import { FOUNDING, PAID_SOON } from '../src/content/pricing';

/** Words that are true before the day and false after it (or the other way round). "What bands ask before they start" is about a band. */
const ONE_SIDE: Record<'en' | 'it' | 'es', RegExp[]> = {
  en: [/until January\b/i, /\bin January\b/i, /(everything|all) (is|’s) free until/i, /until then,? everything/i, /paid plans? (will )?(start|open|have started|are here)\b/i, /(Pro|Bandleader) will be/i, /before (they do|paid plans start)/i, /at (the )?launch/i, /this month only|next month|next year|this year only/i],
  it: [/fino a gennaio/i, /(da|a|in) gennaio\b(?! 2027)/i, /fino ad allora è/i, /tutto gratis fino/i, /piani a pagamento (partono|partiranno|sono partiti)/i, /costerà/i, /al lancio/i, /avvio dei piani/i, /se ti iscrivi prima/i],
  es: [/hasta enero/i, /(desde|en) enero\b(?! de 2027)/i, /hasta entonces todo/i, /gratis hasta enero/i, /planes de pago (empiezan|empezarán|empezaron)/i, /costará/i, /en el lanzamiento/i, /si te registras antes/i],
};
/** The demos play a band's own calendar: "Gigs in January", a year's total. */
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>/g, ' ')
  .replace(/<div class="old" id="try-demo">[\s\S]*?<\/section>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the night the paid plans start', () => {
  const built = Object.values(PAGES).flatMap((rel) => (['en', 'it', 'es'] as const).map((lang) => ({ rel, lang, html: finalizePage(englishPage(rel), rel, lang) })));

  it('no page or schema, in no language, says what holds only before or only after it', () => {
    const bad = built.flatMap(({ rel, lang, html }) => ONE_SIDE[lang].flatMap((re) => { const m = re.exec(words(html)); return m ? [`${lang} ${rel}: ${words(html).slice(Math.max(0, m.index - 50), m.index + 60)}`] : []; }));
    expect(bad).toEqual([]);
  }, 60_000);

  it('nor do the llms files', () => {
    const full = llmsFullTxt(built.filter((b) => b.lang === 'en').map(({ rel, html }) => ({ rel, html })));
    for (const re of ONE_SIDE.en) for (const s of [llmsTxt(), full]) expect(re.exec(s)?.[0]).toBeUndefined();
    expect(full).toContain('January 1, 2027');
  }, 60_000);

  // The page is the same file on both days: what it says has to hold at the last minute of one and the first of the other.
  it.each([['December 31, 2026, 11:59 PM in New York', '2027-01-01T04:59:00Z', false], ['January 1, 2027, midnight in New York', '2027-01-01T05:00:00Z', true]])('%s: the plans’ day is told, and right', (_when, at, started) => {
    const day = new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    expect(day >= PLANS_START).toBe(started);
    // "From January 1, 2027" is a promise the evening before and a fact the day after: the same words, and the same day the schema gives.
    const named = new Date(`${PAID_SOON.button.replace('From ', '')} 12:00 UTC`).toISOString().slice(0, 10);
    expect(named).toBe(PLANS_START);
    for (const s of [PAID_SOON.button, PAID_SOON.help, FOUNDING.who, FOUNDING.steps[0][0]]) expect(s).toContain('January 1, 2027');
    for (const { rel, html } of built.filter((b) => b.lang === 'en' && /paid plans?/i.test(words(b.html)) && ['index.html', 'pricing/index.html', 'band-management-app/index.html'].includes(b.rel))) expect(words(html), rel).toContain('Paid plans from January 1, 2027.');
  });
});

describe('the Money and Quotes pages say the plans’ limits as they are', () => {
  it('one client event a month, 30 days of charts, the money itself complete on Free', () => {
    const say = (slug: string) => CONTENT[slug].details.groups.flatMap((g) => g.items).map((x) => x.line).join('\n');
    expect(LIMITS.free.clientEvents).toBe(1);
    expect(say('quotes-contracts')).toMatch(/One new client event a month, from the quote to the receipt/);
    expect(say('money')).toContain(`The last ${LIMITS.free.chartDays} days on Free, the full history on Pro.`);
    expect(say('money')).toMatch(/exports and the year-end totals are complete on the Free plan too/);
  });
});
