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
  {
    en: /\b(\d+|\{\}) inputs?\b|\bchannels? (with )?details/i,
    word: { it: /canal[ei]/i, de: /kan[aä]l/i, es: /canal/i, fr: /voie/i, pt: /cana(l|is)/i },
  },
  {
    en: /\bnotifications?\b/i,
    word: { it: /notific/i, de: /mitteilung/i, es: /notificaci|avis/i, fr: /notification|alerte/i, pt: /notifica|aviso/i },
  },
];

/** The words the list replaced, each with the thing it stood for. */
const LEFT_BEHIND: Record<L, { word: RegExp; fine?: RegExp }> = {
  it: { word: /\bsetlist\b|capobanda|\bbatterista\/|\bvostr[aoie]\b/i, fine: /quote from/ },
  de: { word: /aushilfe|\bline-?up\b|\bsubs\b|benachrichtigung/i, fine: /High-output PA/ },
  es: { word: /\bbolos?\b|\bgigs?\b|suplente|^Repertorio, tareas|\bvuestr[oa]s?\b/i },
  // "vous" is for the client's texts, and for two people at once.
  fr: { word: /tu en es\b|j['’]y suis|\bgigs?\b|\brider\b|\bline-?up\b|\b(vous|votre|vos)\b|\b(?!(chez|assez|rendez)\b)\w+ez\b/i, fine: /both|quote|only you and the admins|^(Read it and download the PDF|Is that OK for you|Scan to pay|Please |Open it here to accept it|Save the date$|You accepted: )/ },
  pt: { word: /\bgigs?\b|\b(teus?|tuas?|tens|estás|ficheiros?|morada|registad[oa]s?|partilh\w+|secç\w+)\b/i },
};

describe('words that share a line with others', () => {
  // The song's quick settings, three pills in a row on a 390 phone: 31 letters is what the row holds with "A +2" and "21"
  // (the store picture in Italian showed "Conteggio 1 battuta" cut).
  it.each(LANGS)('the three pills over the song’s menu fit in one row in %s', (l) => {
    const d = DICTIONARIES[l];
    const row = [`${d['My key|pill']} A +2`, `${d['Size|text pill']} 21`, `${d['Count-in']} ${d['2 bars|pill']}`].join('');
    expect(row.length).toBeLessThanOrEqual(33);
  });

  it.each(LANGS)('the rider’s box on a gig fits on one line in %s', (l) => {
    const d = DICTIONARIES[l];
    const box = `${d['Rider v{version}|tile'] ?? d['Rider v{version}']} · ${d['{count} inputs']}`.replace('{version}', '3').replace('{count}', '13');
    expect(box.length).toBeLessThanOrEqual(21);
  });

  // Three boxes in a row on a 320 phone: a word of nine letters is broken ("Présen / t", "2 pendient / es").
  it.each(LANGS)('the three boxes of a rehearsal break no word in %s', (l) => {
    const d = DICTIONARIES[l];
    const words = [d['Going|tile'], d['Notes'], d['To-dos|tile'], d['New note'], d['{count} open'].replace('{count}', '2')].join(' ').split(' ');
    expect(words.filter((w) => w.length > 8)).toEqual([]);
  });

  it.each(LANGS)('the balance on a quote says its state in few words in %s', (l) => {
    expect(DICTIONARIES[l]['Not asked yet'].length).toBeLessThanOrEqual(18);
  });
});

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

  // 12-26: the French buttons said "Je viens", the states "Présent" and "ABSENT", the notices "Tu participes à".
  // One verb asks, answers and tells: venir.
  it('French asks, answers and tells who comes with one verb', () => {
    const d = DICTIONARIES.fr;
    const comes = ["I'm in", 'Going', 'Going|member', 'CONFIRMED|member', 'DECLINED|member', 'In|rsvp', 'Declined|rsvp', "Can't make it|member", "You're going", "You'll be there", 'Can you make it?', 'Are you coming?', "You're going to {title}", '{count} in', '1 in', '{count} out', 'In: {names}', 'Everyone is in', 'Split between {count} going'];
    expect(comes.filter((k) => !/\bv(ien[st]|iennent)\b/i.test(d[k] ?? '')).map((k) => `${k} → ${d[k]}`)).toEqual([]);
    const old = /\bprésente?s?\b|\babsente?s?\b|tu y vas|participes à|tu seras là/i;
    const other = /present(s|ed)?\b|on a computer|absen|\bnot (in|on|here)\b/i;
    expect(entries('fr').filter(([k, v]) => old.test(v) && !other.test(k)).map(([, v, key]) => `${key} → ${v}`)).toEqual([]);
    expect(Object.values(DEPUTY_STRINGS.fr).filter((v) => typeof v === 'string' && (old.test(v) || /tu es dispo/i.test(v)))).toEqual([]);
  });

  // "Je viens" beside another person's name: what somebody else answered is told about them, in every language.
  it.each(LANGS)('another person’s answer is not said in the first person in %s', (l) => {
    const d = DICTIONARIES[l];
    const mine = { it: /^(ci sono|non posso)/i, de: /^ich\b/i, es: /^(voy|no puedo|me apunto)/i, fr: /^je\b/i, pt: /^(eu\b|vou|não posso)/i }[l];
    const theirs = ['CONFIRMED|member', 'DECLINED|member', 'Going|member', "Can't make it|member", 'In|rsvp', 'Declined|rsvp', "CAN'T"];
    expect(theirs.filter((k) => !d[k] || mine.test(d[k])).map((k) => `${k} → ${d[k]}`)).toEqual([]);
  });

  it.each(LANGS)('the sub’s reply page speaks the same %s', (l) => {
    const { word } = LEFT_BEHIND[l];
    const texts = Object.values(DEPUTY_STRINGS[l]).filter((v): v is string => typeof v === 'string').map(bare);
    expect(texts.filter((v) => word.test(v))).toEqual([]);
    if (l === 'it') expect(texts).toContain('Scaletta');
  });
});
