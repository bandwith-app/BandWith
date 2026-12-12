/**
 * BandWith is official (owner, 12-11): live on Google Play, the App Store and
 * the web. No page, meta tag, card, schema, llms file, subtitle or script text
 * may still say beta, spots, seats, waitlist, early access or TestFlight as the
 * way in, in any of the three languages. Microphone names (Shure Beta 52 / 58)
 * are product names, not the beta.
 */
import { describe, expect, it as test } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import { PAGES, englishPage, SITE_ROOT } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { LANGS } from '../src/i18n/langs';
import { NOT_FOUND, GIG_PAGE, llmsTxt, llmsFullTxt, OFFER_AVAILABILITY } from '../tools/seo';
import { it as itDict } from '../src/i18n/dict/it';
import { es as esDict } from '../src/i18n/dict/es';

const MICS = /\bBeta (52|58|87A?|91A?)\b/g;
const BANNED: [string, RegExp][] = [
  ['beta', /\bbeta\b/i],
  ['waitlist', /wait\s?list|lista d[’']attesa|lista de espera/i],
  ['open spots / seats', /open spots?|spots? left|posti liberi|posti (rimasti|disponibili)|plazas (libres|disponibles)|seats? left/i],
  ['early access', /early access|accesso anticipato|acceso anticipado/i],
  ['TestFlight', /testflight/i],
  ['the seat counter', /data-cap-|bw_capacity_status|bw_join_waitlist/],
];
const offences = (text: string) => {
  const t = text.replace(MICS, '');
  return BANNED.filter(([, re]) => re.test(t)).map(([name, re]) => `${name}: …${t.slice(Math.max(0, t.search(re) - 60), t.search(re) + 40).replace(/\s+/g, ' ')}…`);
};

const RELS = [...Object.values(PAGES), NOT_FOUND, GIG_PAGE];

describe('BandWith is official: nothing says beta', () => {
  for (const lang of LANGS) {
    test(`every ${lang} page, its meta, cards and schema`, () => {
      const found = RELS.flatMap((rel) => offences(finalizePage(englishPage(rel), rel, lang)).map((o) => `${rel} → ${o}`));
      expect(found).toEqual([]);
    }, 120_000);
  }

  test('llms.txt and llms-full.txt', () => {
    expect(offences(llmsTxt())).toEqual([]);
    const full = llmsFullTxt(Object.values(PAGES).map((rel) => ({ rel, html: finalizePage(englishPage(rel), rel, 'en') })));
    expect(offences(full)).toEqual([]);
  }, 120_000);

  test('the offer is simply in stock: no capped spots', () => {
    expect(OFFER_AVAILABILITY).toBe('https://schema.org/InStock');
  });

  test('the film subtitles, in every language', () => {
    const dir = path.join(SITE_ROOT, 'public/videos/film');
    const vtts = readdirSync(dir).filter((f) => f.endsWith('.vtt'));
    expect(vtts.length).toBeGreaterThanOrEqual(3);
    for (const f of vtts) expect(offences(readFileSync(path.join(dir, f), 'utf8')), f).toEqual([]);
  });

  test('text the scripts write (the Italian and Spanish dictionaries hold every one)', () => {
    const vals = [...Object.values(itDict), ...Object.values(esDict)].join('\n');
    expect(offences(vals)).toEqual([]);
  });
});
