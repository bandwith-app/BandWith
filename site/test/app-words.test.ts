/**
 * The site says the app's words in Italian and Spanish (src/lib/i18n/locales/WORDS.md).
 * Written 12-26: the pages said "Programma" where the app says "Date", "Estoy" where the
 * sub's button says "Me apunto", "bolos" beside "conciertos".
 * 1. A text that is also a text of the app reads as the app shows it, alone or between dots.
 * 2. A button named in a sentence ("tap Add songs") has the app's name.
 * 3. The words the app left behind don't come back, except in titles people search for.
 */
import { CHAPTERS, OPENING } from '../src/content/film';
import { describe, expect, test } from 'vitest';
import APP_IT from '../../src/lib/i18n/locales/it';
import APP_ES from '../../src/lib/i18n/locales/es';
import { it as SITE_IT } from '../src/i18n/dict/it';
import { es as SITE_ES } from '../src/i18n/dict/es';

type L = 'it' | 'es';
type D = Record<string, string>;
const APP: Record<L, D> = { it: APP_IT, es: APP_ES };
const SITE: Record<L, D> = { it: SITE_IT as D, es: SITE_ES as D };
const LANGS: L[] = ['it', 'es'];

/** Straight and curly apostrophes, tags and capitals aside. */
const flat = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/'/g, '’').trim();
/** Two of the app's Spanish texts still say "móvil"; the site says "teléfono", as the app does everywhere else (i18n.test.ts). */
const low = (s: string) => flat(s).toLowerCase().replace(/\bmóvil/g, 'teléfono');

/** Every way the app says an English text, one per context ("Going|tile"). */
function said(l: L): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const [k, v] of Object.entries(APP[l])) {
    const en = flat(k.replace(/\|[^|]*$/, ''));
    if (!out.has(en)) out.set(en, new Set());
    out.get(en)!.add(low(v));
  }
  return out;
}
const SAID: Record<L, Map<string, Set<string>>> = { it: said('it'), es: said('es') };

const DOTTED: Record<L, string[]> = { it: [...SAID.it.keys()].filter((k) => k.includes(' · ')), es: [...SAID.es.keys()].filter((k) => k.includes(' · ')) };

/**
 * Same English, another meaning on the site: a line cut in two, a word on a
 * drawing, a plan's name, a paper's field, a heading of a guide.
 */
const OTHER: Record<string, string> = {
  'band.': 'the end of a headline', room: 'a headline cut in two', you: 'a headline cut in two', 'Your band': 'the start of a headline',
  light: 'the weather in a drawing', rain: 'the weather in a drawing', Free: 'the plan’s name',
  Lead: 'a verb: who leads Live', 'Lead vox': 'a musician on the plot, not a part', Source: 'a column of the input list', View: 'what the tabs are, read aloud',
  Go: 'the count-in’s last beat', Busy: 'more than one band', Out: 'who is not in', Check: 'the soundcheck, on a pad', Hold: 'a date kept, on a pad',
  Answer: 'the answer, not the button', Booked: 'money agreed for a gig', Unread: 'chat messages', Yours: 'your data',
  Set: 'a part of the show', Duo: 'the phone that folds', Confirmed: 'a rehearsal, not a gig', Active: 'a poll, not a rehearsal', On: 'the demo’s Wi‑Fi', Time: 'a gig’s hours, start and end', Waiting: 'one answer, on a pad',
  'Pick a date': 'a step’s title', 'Getting in': 'signing in to the app, not the venue’s door', 'Start from': 'what a setlist starts with, not where somebody leaves from', 'Rehearse': 'a feature’s title, not the button',
  // The guides and their papers.
  More: 'a sum: plus', Contact: 'a field of the rider', 'Who reads it': 'a guide’s heading', 'How to send it': 'a guide’s heading', 'Pick one': 'a paper, in a guide',
  'Start here': 'a guide’s heading', Until: 'a field of the contract', From: 'who the paper is from', To: 'who the paper is for', Invoice: 'a paper asking for payment',
  Tax: 'a field of the paper', Reference: 'a field of the paper', 'Pay by': 'a field of the paper', Send: 'what to send us, a heading', Keep: 'what not to send us, a heading',
  Artist: 'who plays, in the contract', 'Starts at': 'a column of a table', 'Balance due': 'a field of the paper', 'The band brings': 'the contract', Due: 'a field of the paper',
  'For the band': 'who signs the contract', 'Band leader': 'a field of the contract', 'Band name': 'a field of the paper',
  // Community and Agencies: what comes later, not in the app yet.
  Latin: 'a kind of band', Corporate: 'a kind of event', 'Date on hold': 'an agency’s hold', 'Let go': 'a hold that ended', Break: 'the pause between two sets', Late: 'a musician on the road',
};

/** A page's title, its line in the results of a search and a big heading keep the word people type: "bolos". */
const SEARCHED = /\| BandWith$|^BandWith – |^The BandWith App: |^The free band manager app for|^Every gig starts with one date\.$|^One gig, start to finish\.$|^Get the gig,<br>get paid\.$|^Find a gig$|^I play .* and I’m looking for/;

/** What the film says: the page writes the words the voice speaks (content/film.ts). */
const SPOKEN = new Set([...OPENING, ...CHAPTERS.flatMap((c) => c.says)]);

/** The words the app left behind (oneWord.test.ts), and the site's own. */
const LEFT_BEHIND: Record<L, { word: RegExp; fine?: RegExp }> = {
  it: { word: /\bsetlist\b|capobanda|partitur|\bingressi\b|^[^.]* · programma\b/i, fine: /Setlist Helper|setlist-|Talk next to the plans/ },
  // A chord chart: "cifrado" is what people type and say; the app's screen is the "cuadro de acordes" (its tab, "Chart", is "Cuadro").
  es: { word: /\bbolos?\b|\bgigs\b|suplente|\bcuadros?\b(?! de acordes)|\brepertorios\b|\blista de entradas\b/i, fine: /three sample nights|\bChart\b|still in the box\.$|the composer is replaced/ },
};

/** App texts long enough to be a name: "Add songs", "My key"; one word only after "tap". */
const longest = (l: L, words: string[]): string | null => {
  for (let n = Math.min(words.length, 7); n > 0; n--) {
    const s = words.slice(0, n).join(' ');
    if (SAID[l].has(s)) return s;
  }
  return null;
};
/** Names the site uses in sentences without a "tap" before them. */
const NAMED = ['I’m in', 'My songs', 'My money', 'My pencil', 'Your turn', 'Show readiness', 'Paper charts', 'Band fund', 'Made with BandWith'];

describe.each(LANGS)('the site in %s says the app’s words', (l) => {
  const site = Object.entries(SITE[l]);

  test('a text of the app reads as in the app', () => {
    const off = site.flatMap(([k, v]) => {
      const app = SAID[l].get(flat(k));
      return app && !(flat(k) in OTHER) && !app.has(low(v)) ? [`${k} → ${v} (app: ${[...app].join(' / ')})`] : [];
    });
    expect(off).toEqual([]);
  });

  test('a text of the app between dots does too', () => {
    // "Hudson Valley Wedding · Velvet Static": the head of a screen, drawn on the page.
    const off = site.flatMap(([k, v]) => {
      if (!k.includes(' · ')) return [];
      const parts = v.split(' · ').map(low);
      // "Asked · no answer yet" is one text of the app, dot included.
      const whole = DOTTED[l].filter((x) => flat(k).includes(x)).join(' · ').split(' · ');
      return k.split(' · ').map(flat).flatMap((p) => {
        const app = SAID[l].get(p);
        return app && !(p in OTHER) && !whole.includes(p) && ![...app].some((a) => parts.includes(a)) ? [`${k} → ${v} (${p} is ${[...app].join(' / ')})`] : [];
      });
    });
    expect(off).toEqual([]);
  });

  test('a button named in a sentence has the app’s name', () => {
    const off = site.flatMap(([k, v]) => {
      if (SAID[l].has(flat(k))) return [];
      const en = flat(k), names = new Set(NAMED.filter((n) => new RegExp(`(^|[^\\w’])${n}(?![\\w’])`).test(en)));
      for (const m of en.matchAll(/\b[Tt]ap ([A-Z][^.,;:!?“”·]*)/g)) {
        const name = longest(l, m[1].split(' '));
        if (name) names.add(name);
      }
      return [...names].filter((n) => ![...(SAID[l].get(n) ?? [])].some((a) => low(v).includes(a))).map((n) => `${n} in: ${k} → ${v} (app: ${[...(SAID[l].get(n) ?? ['nothing'])].join(' / ')})`);
    });
    expect(off).toEqual([]);
  });

  test('the words left behind don’t come back', () => {
    const { word, fine } = LEFT_BEHIND[l];
    const off = site.filter(([k, v]) => word.test(v.split(/<[^>]+>/).join('')) && !SEARCHED.test(k) && !SPOKEN.has(k) && !fine?.test(k)).map(([k, v]) => `${k} → ${v}`);
    expect(off).toEqual([]);
  });
});

test('every exception is still a text of the site and of the app', () => {
  const keys = new Set(LANGS.flatMap((l) => Object.keys(SITE[l]).flatMap((k) => k.split(' · ').map(flat))));
  expect(Object.keys(OTHER).filter((k) => !keys.has(k) || !SAID.it.has(k))).toEqual([]);
});
