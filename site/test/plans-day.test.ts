/**
 * The paid plans are on sale since January 1, 2027, and the site says so: no page, question, schema or llms file, in no
 * language, still announces them for a day to come. The day itself stays only in the rules that need it: who is a founding
 * band, and who has Pro free until March 31 (pricing.test.ts, terms.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { PLANS_START, llmsFullTxt, llmsTxt } from '../tools/seo';
import { LIMITS } from '../src/content/limits';
import { PAGES as CONTENT } from '../src/content/pages';

/** Words that announce the plans, or that were true only before them. "What bands ask before they start" is about a band. */
const AHEAD: Record<'en' | 'it' | 'es', RegExp[]> = {
  en: [/until January\b/i, /\bin January\b/i, /(everything|all) (is|’s) free until/i, /until then,? everything/i, /paid plans? (will|start|open|from January)\b/i, /(a month|a year\)|per band) from January/i, /start on January 1, 2027/i, /(Pro|Bandleader) will be/i, /before paid plans start/i, /at (the )?launch/i],
  it: [/fino a gennaio/i, /(da|a|in) gennaio\b(?! 2027)/i, /fino ad allora è/i, /tutto gratis fino/i, /piani a pagamento (dal|partono|partiranno)/i, /partono il 1° gennaio/i, /costerà/i, /al lancio/i, /avvio dei piani/i],
  es: [/hasta enero/i, /(desde|en) enero\b(?! de 2027)/i, /hasta entonces todo/i, /gratis hasta enero/i, /planes de pago (desde|empiezan|empezarán)/i, /empiezan el 1 de enero/i, /costará/i, /en el lanzamiento/i],
};
/** The demos play a band's own calendar: "Gigs in January", a year's total. */
const words = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>/g, ' ')
  .replace(/<div class="old" id="try-demo">[\s\S]*?<\/section>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the paid plans are on sale', () => {
  const built = Object.values(PAGES).flatMap((rel) => (['en', 'it', 'es'] as const).map((lang) => ({ rel, lang, html: finalizePage(englishPage(rel), rel, lang) })));

  it('no page or schema, in no language, announces them for later', () => {
    const bad = built.flatMap(({ rel, lang, html }) => AHEAD[lang].flatMap((re) => { const m = re.exec(words(html)); return m ? [`${lang} ${rel}: ${words(html).slice(Math.max(0, m.index - 50), m.index + 60)}`] : []; }));
    expect(bad).toEqual([]);
  }, 60_000);

  it('nor do the llms files', () => {
    const full = llmsFullTxt(built.filter((b) => b.lang === 'en').map(({ rel, html }) => ({ rel, html })));
    for (const re of AHEAD.en) for (const s of [llmsTxt(), full]) expect(re.exec(s)?.[0]).toBeUndefined();
  }, 60_000);

  it('the schema gives the day they opened, as the app’s guide does', () => {
    expect(PLANS_START).toBe('2027-01-01');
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
