/**
 * The site's examples are American: a New York-area gig with real-sounding
 * names, month-first dates and 12-hour times in English; Italian and Spanish
 * pages keep their own wording and the 24-hour clock, never Italian places.
 * This guards every page, every demo script and both dictionaries, so a
 * placeholder ("Client A"), a Milan venue or "20:30" cannot come back with
 * the next batch of copy.
 */
import { describe, expect, it, vi } from 'vitest';

// Every page built in every language: more than the default 5 s on a busy machine.
vi.setConfig({ testTimeout: 30_000 });
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { PAGES as FILES, englishPage } from '../tools/pages';
import { clock12 } from '../src/core/time';
import { makeTranslator, time24, translateTree } from '../src/i18n/translate';
import it_ from '../src/i18n/dict/it.json';
import es_ from '../src/i18n/dict/es.json';

const SRC = path.resolve(__dirname, '../src');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
/** Script and content sources, comments left out (they may name what was replaced). */
const SOURCES = walk(SRC)
  .filter((f) => f.endsWith('.ts') && !f.includes(`${path.sep}i18n${path.sep}dict${path.sep}`))
  .map((f) => [path.relative(SRC, f), readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')] as const);

const PLACEHOLDER = /\bClient [A-Z]\b|\bCliente [A-Z]\b/;
const ITALIAN_PLACE = /\bMilan[oa]?\b|\bMilán\b|Villa Necchi|\b[Vv]ia Mozart\b|Terrazza Aurora|\bNavigli\b|\bBrera\b/;
const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
/** "21 Nov": the day before the month ("02 September" is a setlist number and a song). */
const DAY_FIRST = new RegExp(`\\b[1-9]\\d? (${MONTHS})[a-z]*\\b`);
/** A time only the 24-hour clock writes: 13:00–23:59, or a leading zero (00:30, 09:41). */
const CLOCK_24 = /(?<![\d:])(1[3-9]|2[0-3]|0\d):[0-5]\d(?![\d:]| ?[AP]M)/;
const find = (re: RegExp, s: string) => { const m = re.exec(s); return m ? s.slice(Math.max(0, m.index - 30), m.index + 40).replace(/\s+/g, ' ') : null; };

/** What a visitor reads or hears on a page: its text, alt texts and labels. */
function readable(html: string): string {
  const doc = new JSDOM(html).window.document;
  doc.querySelectorAll('script, style, template').forEach((n) => n.remove());
  const attrs = [...doc.querySelectorAll('[alt], [aria-label], [title], [placeholder]')]
    .flatMap((el: Element) => ['alt', 'aria-label', 'title', 'placeholder'].map((a) => el.getAttribute(a) ?? ''));
  const meta = [...doc.querySelectorAll('meta[name="description"], meta[property^="og:"]')].map((m: Element) => m.getAttribute('content') ?? '');
  return [doc.title, ...meta, doc.body.textContent ?? '', ...attrs].join('\n');
}

describe('US examples in English', () => {
  it('no placeholder client and no Italian place in any script or content source', () => {
    for (const [file, code] of SOURCES) {
      expect(find(PLACEHOLDER, code), file).toBeNull();
      expect(find(ITALIAN_PLACE, code), file).toBeNull();
    }
  });

  it('demo scripts write month-first dates and never a 24-hour time', () => {
    for (const [file, code] of SOURCES) {
      // Song lengths ("4:05") and the player's position are durations, not times of day.
      if (/stageModel\.ts$|demos[\\/]songs\.ts$/.test(file)) continue;
      expect(find(DAY_FIRST, code), file).toBeNull();
      expect(find(CLOCK_24, code), file).toBeNull();
    }
  });

  it('every English page reads the same way: no placeholder, no Italian place, month-first dates, 12-hour times', () => {
    for (const rel of Object.values(FILES)) {
      const text = readable(englishPage(rel));
      expect(find(PLACEHOLDER, text), rel).toBeNull();
      expect(find(ITALIAN_PLACE, text), rel).toBeNull();
      expect(find(DAY_FIRST, text), rel).toBeNull();
      expect(find(CLOCK_24, text), rel).toBeNull();
    }
  });

  it('the demo gig is one gig everywhere it is named', () => {
    const all = SOURCES.map(([, code]) => code).join('\n');
    expect(all).toMatch(/Hudson Valley Wedding/);
    expect(all).toMatch(/Glenwood Manor/);
    // One venue for the wedding, one for the rooftop session: no second spelling.
    expect(all).not.toMatch(/Glenwood (Hall|House|Mansion)|Rooftop Aurora/);
  });
});

describe('Italian and Spanish keep their own clock and wording, with the same American gig', () => {
  for (const [lang, dict] of [['it', it_], ['es', es_]] as const) {
    it(`${lang}: no Italian place, no placeholder client, no AM/PM left in a translation`, () => {
      for (const [k, v] of Object.entries(dict as Record<string, string>)) {
        expect(find(ITALIAN_PLACE, v), k).toBeNull();
        expect(find(PLACEHOLDER, v), k).toBeNull();
        expect(find(/\d:\d\d ?[AP]M\b/, v), k).toBeNull();
        // The English side of the dictionary follows the same rules as the pages.
        expect(find(PLACEHOLDER, k), k).toBeNull();
        expect(find(ITALIAN_PLACE, k), k).toBeNull();
        expect(find(DAY_FIRST, k), k).toBeNull();
        expect(find(CLOCK_24, k), k).toBeNull();
      }
    });
  }

  it('a 12-hour time becomes a 24-hour time: alone, as a range, across midnight', () => {
    expect(time24('3:00 PM')).toBe('15:00');
    expect(time24('11:30 AM')).toBe('11:30');
    expect(time24('12:00 PM')).toBe('12:00');
    expect(time24('12:41 AM')).toBe('00:41');
    expect(time24('7:00–10:00 PM')).toBe('19:00–22:00');
    expect(time24('7:00 – 10:00 PM')).toBe('19:00 – 22:00');
    expect(time24('8:30 PM–12:30 AM')).toBe('20:30–00:30');
    expect(time24('11:00 AM–1:00 PM')).toBe('11:00–13:00');
    expect(time24('4:05')).toBeNull(); // a song's length
    expect(time24('Load-in 3:00 PM')).toBeNull(); // a sentence: it has its own key
  });

  it('the translator applies it to a bare time, a {t} slot and a time cell at the edge of a label', () => {
    const t = makeTranslator('it', {
      'Rehearsals': 'Prove',
      'Oct 12, {t}': '12 ott, {t}',
      'Accepted by {x} on Oct {n}, {t} · version 1': 'Accettato da {x} il {n} ott, {t} · versione 1',
    });
    const tr = (html: string) => {
      const doc = new JSDOM(`<body>${html}</body>`).window.document;
      translateTree(doc.body, t);
      return doc.body.innerHTML;
    };
    expect(tr('<dd>3:00 PM</dd>')).toBe('<dd>15:00</dd>');
    expect(tr('<dd>8:30 PM–12:30 AM</dd>')).toBe('<dd>20:30–00:30</dd>');
    expect(tr('<time>6:42 PM</time>')).toBe('<time>18:42</time>');
    expect(tr('<p>Oct 12, 6:47 PM</p>')).toBe('<p>12 ott, 18:47</p>');
    expect(tr('<p>Accepted by Emma Parker on Oct 12, 7:03 PM · version 1</p>')).toBe('<p>Accettato da Emma Parker il 12 ott, 19:03 · versione 1</p>');
    expect(tr('<p><span class="cell">11:30 AM</span>Rehearsals</p>')).toBe('<p><span class="cell">11:30</span>Prove</p>');
    expect([...t.misses]).toEqual([]);
  });
});

describe('the demos’ clock', () => {
  it('writes minutes since midnight the US way', () => {
    expect(clock12(0)).toBe('12:00 AM');
    expect(clock12(41)).toBe('12:41 AM');
    expect(clock12(11 * 60 + 30)).toBe('11:30 AM');
    expect(clock12(12 * 60)).toBe('12:00 PM');
    expect(clock12(14 * 60 + 2)).toBe('2:02 PM');
    expect(clock12(18 * 60 + 40 + 23)).toBe('7:03 PM');
  });
});

/**
 * Money in the examples is American too: dollars, the sign before the amount
 * ("$1,900", "$2,400.00"), and no tax line on the wedding's quote (a New York
 * band's quote carries no VAT). Italian and Spanish show the same dollars the
 * way they write amounts ("1.900 $", "1900 $").
 */
describe('the examples’ money is in dollars, with no tax line', () => {
  const DEMO = /^(content[\\/]demos[\\/]|ui[\\/]demos[\\/]|content[\\/]roles\.ts$|ui[\\/]heroScreen\.ts$)/;

  it('no euro sign in any script or content source (the dot font keeps its glyph)', () => {
    for (const [file, code] of SOURCES) {
      if (/ui[\\/]dotText\.ts$/.test(file)) continue;
      expect(find(/€/, code), file).toBeNull();
    }
  });

  it('no VAT or tax line in a demo', () => {
    for (const [file, code] of SOURCES) {
      if (!DEMO.test(file)) continue;
      expect(find(/\bVAT\b|\bIVA\b|\b[Ss]ales tax\b|\bTax\b/, code), file).toBeNull();
    }
  });

  it('no euro on any English page, and the dictionaries follow', () => {
    for (const rel of Object.values(FILES)) expect(find(/€/, readable(englishPage(rel))), rel).toBeNull();
    for (const dict of [it_, es_]) {
      for (const [k, v] of Object.entries(dict as Record<string, string>)) {
        expect(find(/€|\{eur\}/, k), k).toBeNull();
        expect(find(/€|\{eur\}/, v), k).toBeNull();
        // A translated amount keeps the dollar, after the number: never "$1,900" left as it was.
        expect(find(/\$\d/, v), k).toBeNull();
      }
      expect(Object.keys(dict)).not.toContain('VAT 22%');
    }
  });

  it('the quote adds up: two lines, one total, a 25% deposit', () => {
    const quote = SOURCES.find(([f]) => /content[\\/]demos[\\/]quotes-contracts\.ts$/.test(f))![1];
    const amount = (label: string) => Number(new RegExp(`${label}</span><(?:span|strong)>\\$([\\d,]+\\.\\d\\d)<`).exec(quote)![1].replace(/,/g, ''));
    const lines = [...quote.matchAll(/<strong>\$([\d,]+\.\d\d)<\/strong>/g)].map((m) => Number(m[1].replace(/,/g, '')));
    expect(lines).toEqual([2100, 300]);
    expect(amount('Total')).toBe(2400);
    expect(amount('Deposit 25%')).toBe(600);
    expect(quote).not.toMatch(/Subtotal/);
  });

  it('Italian and Spanish write the same dollars their own way, with or without cents', () => {
    const it2 = makeTranslator('it', { 'Five fees · {usd}': 'Cinque compensi · {usd}' });
    const es2 = makeTranslator('es', { 'Five fees · {usd}': 'Cinco cachés · {usd}' });
    const nb = (s: string | null) => (s ?? '').replace(/ /g, ' ');
    expect(nb(it2.text('$1,900'))).toBe('1.900 $');
    expect(nb(es2.text('$1,900'))).toBe('1900 $');
    expect(nb(es2.text('$12,500'))).toBe('12.500 $');
    expect(nb(it2.text('$2,400.00'))).toBe('2.400,00 $');
    expect(nb(es2.text('$2,400.00'))).toBe('2400,00 $');
    expect(nb(it2.text('Five fees · $1,900'))).toBe('Cinque compensi · 1.900 $');
    expect(nb(es2.text('Five fees · $1,900'))).toBe('Cinco cachés · 1900 $');
  });
});
