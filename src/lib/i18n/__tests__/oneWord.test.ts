/**
 * One word per thing and per language (the list is in locales/WORDS.md).
 * Written after the store pictures showed "setlist" next to "scaletta" in
 * Italian: every string about a setlist, a gig, a rehearsal, a sub or a rider
 * uses the word of the list, and the words we left behind don't come back.
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';
import { DEPUTY_STRINGS } from '@/deputy/strings';

const DICTIONARIES = await loadAllDictionaries();
type L = 'it' | 'de' | 'es' | 'fr' | 'pt';
const LANGS: L[] = ['it', 'de', 'es', 'fr', 'pt'];

/** Placeholders are names in the code, not words. The words after "|" are the context. */
const bare = (s: string) => s.replace(/\{\w+\}/g, '{}');
const entries = (l: L) => Object.entries(DICTIONARIES[l]).map(([k, v]) => [bare(k.split('|')[0]), bare(v), k] as const);

const WORDS: { en: RegExp; word: Record<L, RegExp>; /** Said without the word on purpose. */ fine?: RegExp }[] = [
  {
    en: /setlist/i,
    word: { it: /scalett/i, de: /setlist/i, es: /setlist/i, fr: /setlist/i, pt: /setlist/i },
    fine: /^(Setlist order \(|Update setlist$)/,
  },
  {
    en: /\brehearsals?\b/i,
    word: { it: /\bprov[aei]/i, de: /prob/i, es: /ensay/i, fr: /répét/i, pt: /ensai/i },
    fine: /^(Rehearsal availability poll published|Save rehearsal$)/,
  },
  {
    en: /\b(a|the|your) subs?\b/i,
    word: { it: /sostitu/i, de: /vertret/i, es: /sustitu/i, fr: /rempla[cç]/i, pt: /substitu/i },
  },
  {
    en: /\brider\b/i,
    word: { it: /rider|scheda tecnica/i, de: /rider/i, es: /rider/i, fr: /fiche/i, pt: /rider/i },
    fine: /^SHARE RIDER PDF$/,
  },
  {
    en: /\blineups?\b/i,
    word: { it: /formazion/i, de: /besetzung/i, es: /formaci/i, fr: /formation/i, pt: /formaç/i },
    fine: /default lineup size|^(Everyone in the lineup|All lineup)/i,
  },
];

/** The words the list replaced, each with the thing it stood for. */
const LEFT_BEHIND: Record<L, { word: RegExp; fine?: RegExp }> = {
  it: { word: /\bsetlist\b|capobanda|\bbatterista\/|\bvostr[aoie]\b/i, fine: /quote from/ },
  de: { word: /aushilfe|\bline-?up\b|\bsubs\b/i, fine: /High-output PA/ },
  es: { word: /\bbolos?\b|\bgigs?\b|suplente|^Repertorio, tareas|\bvuestr[oa]s?\b/i },
  fr: { word: /\bgigs?\b|\brider\b|\bline-?up\b/i },
  pt: { word: /\bgigs?\b|\b(teus?|tuas?|tens|estás|ficheiros?|morada|registad[oa]s?|partilh\w+|secç\w+)\b/i },
};

describe('one word per thing (locales/WORDS.md)', () => {
  it.each(LANGS)('%s uses the word of the list', (l) => {
    const off = entries(l).flatMap(([k, v, key]) =>
      WORDS.filter((w) => w.en.test(k) && !w.fine?.test(k) && !w.word[l].test(v)).map(() => `${key} → ${v}`),
    );
    expect(off).toEqual([]);
  });

  it.each(LANGS)('%s does not use the words it left behind', (l) => {
    const { word, fine } = LEFT_BEHIND[l];
    const off = entries(l).filter(([k, v]) => word.test(v) && !fine?.test(k)).map(([, v, key]) => `${key} → ${v}`);
    expect(off).toEqual([]);
  });

  it.each(LANGS)('the sub’s reply page speaks the same %s', (l) => {
    const { word } = LEFT_BEHIND[l];
    const texts = Object.values(DEPUTY_STRINGS[l]).filter((v): v is string => typeof v === 'string').map(bare);
    expect(texts.filter((v) => word.test(v))).toEqual([]);
    if (l === 'it') expect(texts).toContain('Scaletta');
  });
});
