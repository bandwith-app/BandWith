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
  {
    en: /\bplay in sync\b/i,
    word: { it: /play in sync/i, de: /synchron abspielen/i, es: /play en sincronía/i, fr: /lire en synchro/i, pt: /tocar em sincronia/i },
  },
];

/** The words the list replaced, each with the thing it stood for. */
const LEFT_BEHIND: Record<L, { word: RegExp; fine?: RegExp }> = {
  it: { word: /\bsetlist\b|capobanda|\bbatterista\/|\bvostr[aoie]\b/i, fine: /quote from|^We answered your message about/ },
  de: { word: /aushilfe|\bline-?up\b|\bsubs\b|benachrichtigung/i, fine: /High-output PA/ },
  es: { word: /\bbolos?\b|\bgigs?\b|suplente|^Repertorio, tareas|\bvuestr[oa]s?\b/i },
  // "vous" is for the client's texts, and for two people at once.
  fr: { word: /tu en es\b|j['’]y suis|\bgigs?\b|\brider\b|\bline-?up\b|\b(vous|votre|vos)\b|\b(?!(chez|assez|rendez)\b)\w+ez\b/i, fine: /both|quote|only you and the admins|^(We answered your message about|Read it and download the PDF|Is that OK for you|Scan to pay|Please |Open it here to accept it|Save the date$|You accepted: |You already paid |You can see it here:$|The balance is |The deposit that confirms|It’s paid in full\. Thank you|Here is the quote you accepted from|If you have any questions, write to us)/ },
  pt: { word: /\bgigs?\b|\b(teus?|tuas?|tens|estás|ficheiros?|morada|registad[oa]s?|partilh\w+|secç\w+)\b/i },
};

// Second walk, 2-E E6: "Song auslassen", then "Überspringen" on each row, then "ausgelassen".
describe('skipping a song tonight is one word', () => {
  const STEM: Record<L, RegExp> = { it: /salt/i, de: /aus(ge)?lass/i, es: /salt/i, fr: /saut/i, pt: /pul/i };
  it.each(LANGS)('the button, each row and the message say it the same way in %s', (l) => {
    const d = DICTIONARIES[l];
    for (const key of ['Skip a song', 'Skip|song', 'Skip {title} tonight', '{title} skipped tonight, for everyone · Undo']) expect(d[key] ?? d[key.split('|')[0]], key).toMatch(STEM[l]);
  });
});

// Third walk, R8: "Du leitest" in the bar, "Du führst" over the setlist. The same mix in three more languages.
describe('leading the band is one word', () => {
  const STEM: Record<L, RegExp> = { it: /guid/i, de: /leite/i, es: /dirig/i, fr: /mèn|men/i, pt: /condu/i };
  const OTHER: Record<L, RegExp> = { it: /dirig|condu/i, de: /führ/i, es: /gu[ií]a|lider/i, fr: /guid|dirig|meneur/i, pt: /lidera(?!nça)|guia/i };
  const SAID = [
    'Leading', 'Leading · the band follows you', '{name} leads', 'The leader leads', 'Nobody is leading', 'Nobody is leading · Take the lead',
    '{name} leads now. They will be told, and the band follows you from this song.', 'Another admin leads now. They will be told, and the band follows you from this song.',
    "You're no longer an admin for this band: another admin needs to lead.", "This device can't lead the band without internet.",
  ];
  const ALSO = ['Take the lead', 'Take the lead?', '{name} took the lead', 'Another admin took the lead', 'Leader left Live', 'The band changed who can lead: connect to the internet once to follow the leader.'];
  it.each(LANGS)('the bar, the setlist and the messages say it the same way in %s', (l) => {
    const d = DICTIONARIES[l];
    for (const key of SAID) expect(d[key], key).toMatch(STEM[l]);
    for (const key of [...SAID, ...ALSO]) expect(d[key], key).not.toMatch(OTHER[l]);
  });
});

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

/**
 * Money has a direction, and "owed" and "due" say it only in English.
 * 12-26: the year-end page listed what the band still has to PAY its musicians as "Ancora da ricevere",
 * and an admin read "Da ricevere" beside a musician the band had not paid yet.
 * - pays: the band pays its musicians, read by an admin
 * - gets: money that comes to the reader: a musician's own fee, or the client's to the band
 * - client: read by the client, who pays the band
 */
describe('who pays whom', () => {
  type Way = 'pays' | 'gets' | 'client';
  const WAY: Record<string, Way> = {
    'Still owed for {year}': 'pays', 'Owed|toPay': 'pays', 'OWED|toPay': 'pays', '{amount} owed|toPay': 'pays',
    'Received {paid} · still owed {due}': 'pays', 'Received in {year} · {due} still owed for {year}': 'pays', '{amount} of what is owed is from before {year}': 'pays', 'Received {paid} · sent {sent} · still owed {due}': 'pays',
    'Received {year}: {amount}, {owed} owed|toPay': 'pays', 'Received {year}: {amount}, {sent} not received yet, {owed} owed|toPay': 'pays',
    'Gigs played, earned and still owed|toPay': 'pays',
    'Payouts due': 'pays', 'Payouts due · {title}': 'pays', 'Payouts due · {count} · {amount}': 'pays', 'PAYOUTS DUE · {count}': 'pays', 'COMING UP|payouts': 'pays',
    'Home shows what needs you next: missing answers, payouts due and the next gig.': 'pays', 'Missing answers, payouts due and your next gig, at a glance.': 'pays',
    'Owed': 'gets', 'OWED': 'gets', 'Owed|payout': 'gets', 'OWED|payout': 'gets', '{amount} owed': 'gets',
    'Received {year}: {amount}, {owed} owed': 'gets', 'Received {year}: {amount}, {sent} not received yet, {owed} owed': 'gets',
    'Gigs played, earned and still owed': 'gets', "You're owed {amount}": 'gets', 'Owed to you': 'gets',
    'To collect': 'gets', 'Still to collect': 'gets', 'Yes, still to collect': 'gets', '{paid} paid, {rest} still to collect': 'gets',
    'Then {rest} is still to collect.': 'gets', '{paid} was paid. Is the other {rest} still to collect?': 'gets', 'Still to collect in other currencies: {amounts}.': 'gets', 'Balance due|toCollect': 'gets',
    'Balance due': 'client', 'Total due: {amount}': 'client', 'DUE': 'client',
  };
  /** The verbs of each way. A word that says no direction ("offen", "pendiente") is fine except where the band pays. */
  const PAYS: Record<L, RegExp> = { it: /\bpagare\b|da fare/i, de: /auszu(zahlen)?|auszahlung/i, es: /\bpagar\b|pagos? por hacer|de pago\b/i, fr: /\bverser\b|paiements? à faire/i, pt: /\bpagar\b|pagamentos? a fazer/i };
  const GETS: Record<L, RegExp> = { it: /\bricevere\b|incassare|\bspett|\bdevono\b/i, de: /\bzu\b.*erhalten|einzunehmen|steht zu/i, es: /\bcobrar\b|\brecibir\b|\bdeben\b/i, fr: /encaisser|recevoir|\bdoit\b/i, pt: /\breceber\b|\bdevem\b/i };
  const CLIENT: Record<L, RegExp> = { it: /\bpagare\b/i, de: /offen/i, es: /pendiente|\bpagar\b/i, fr: /\bpayer\b/i, pt: /\bpagar\b/i };

  // A new text about money owed has to be judged here, not guessed.
  it('every text about money still to move has its way', () => {
    const about = /\bowed\b|\bpayouts due\b|\bstill to collect\b|^to collect$|^(balance|total) due\b|^due(\||$)/i;
    // "DUE|invoice" and "Due" are dates on a paper and on a task; "Who is owed" is read aloud over the band's list.
    const dates = ['DUE|invoice', 'Due', 'Who is owed'];
    expect(entries('it').map(([, , k]) => k).filter((k) => about.test(k) && !(k in WAY) && !dates.includes(k))).toEqual([]);
    expect(Object.keys(WAY).filter((k) => !(k in DICTIONARIES.it))).toEqual([]);
  });

  it.each(LANGS)('no text points the wrong way in %s', (l) => {
    const d = DICTIONARIES[l];
    const off = Object.entries(WAY).filter(([k, way]) => {
      const v = bare(d[k] ?? '');
      if (way === 'pays') return !PAYS[l].test(v) || GETS[l].test(v);
      if (way === 'gets') return PAYS[l].test(v);
      return !CLIENT[l].test(v) || GETS[l].test(v);
    });
    expect(off.map(([k, way]) => `${k} (${way}) → ${d[k]}`)).toEqual([]);
  });
});

/**
 * 2.0, "one system": the same action has the same name wherever it is. The way there was said in five ways, the way into
 * a band in four, closing a notice in three, and one of the four entries of Create started with another verb.
 */
describe('one name per action', () => {
  const SOURCES = import.meta.glob<string>(['/src/app/**/*.{ts,tsx}', '!/src/app/**/__tests__/**', '!/src/app/**/*.test.*'], { query: '?raw', import: 'default', eager: true });
  /** The name it lost → the one it has. */
  const RENAMED: Record<string, string> = {
    MAP: 'Directions', Map: 'Directions', Maps: 'Directions', 'Open in Maps': 'Directions',
    'Add personal gig': 'New personal gig',
    'Join with a code': 'Join a band', 'Join my band': 'Join a band', 'Join my band (invite or email)': 'Join a band', 'Join band': 'Join',
    OK: 'Close', 'Got it': 'Close',
  };
  const said = (source: string, words: string) => ["'", '"', '`'].some((q) => source.includes(`t(${q}${words}${q}`));

  it('no screen says a name that was left', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(300);
    const off = Object.entries(SOURCES).flatMap(([file, source]) => Object.keys(RENAMED).filter((old) => said(source, old)).map((old) => `${file}: "${old}" is "${RENAMED[old]}" now`));
    expect(off).toEqual([]);
  });

  it.each(LANGS)('%s has the new names and not the old ones', (l) => {
    const d = DICTIONARIES[l];
    expect(Object.keys(RENAMED).filter((old) => old in d)).toEqual([]);
    expect([...new Set(Object.values(RENAMED))].filter((now) => !d[now])).toEqual([]);
  });

  // Dec 27: German said "Löschen" on every search, the word of every delete; Spanish deleted a poll with the word that empties a search.
  it.each(LANGS)('emptying a field, a search or a filter is one word, deleting another, in %s', (l) => {
    const d = DICTIONARIES[l];
    const empties = { it: /cancell/i, de: /leeren/i, es: /\bborr(?!ador)/i, fr: /effac/i, pt: /\blimp/i }[l];
    const deletes = { it: /elimin/i, de: /lösch/i, es: /elimin/i, fr: /supprim/i, pt: /exclu|apag/i }[l];
    for (const k of ['Clear', 'Clear search', 'Clear pad']) expect(d[k], k).toMatch(empties);
    for (const k of ['Clear', 'Clear search', 'Clear pad', 'Clear filter']) expect(d[k], k).not.toMatch(deletes);
    // The list of notifications goes for good: that one is a delete.
    for (const k of ['Delete', 'Clear|notifications', 'Erase them and sign out']) expect(d[k], k).toMatch(deletes);
    // A search finds the account page by any word; "cancellation" is the quote's terms.
    const off = Object.entries(d).filter(([k, v]) => /\bdelet|^erase/i.test(k) && empties.test(v) && !/^delete my account, close/.test(k));
    expect(off.map(([k, v]) => `${k} → ${v}`)).toEqual([]);
  });

  it.each(LANGS)('the four entries of Create say "new" the same way in %s', (l) => {
    const d = DICTIONARIES[l];
    const word = { it: /^nuov[oa]\b/i, de: /^neue[rs]?\b/i, es: /^nuev[oa]\b/i, fr: /^nouve(au|lle)\b/i, pt: /^nov[oa]\b/i }[l];
    expect(['New gig', 'New rehearsal', 'New quote', 'New personal gig'].filter((k) => !word.test(d[k] ?? '')).map((k) => `${k} → ${d[k]}`)).toEqual([]);
  });

  // The fourth walk (Dec 28), X3: "A SEGUIR LEO" over the song read "Up next: Leo"; "Solo en 8 s", "only in 8 s".
  it('following somebody in Live is not what comes next, nor an order, and Stop is one word on its button', () => {
    const d = DICTIONARIES;
    expect(d.pt['Following {name}']).toBe(`${d.pt.Following} {name}`);
    expect(d.it['Following {name}']).toBe(`${d.it.Following} {name}`);
    for (const l of LANGS) expect(d[l]['Following {name}'].toLowerCase(), l).not.toContain(d[l]['Up next'].toLowerCase());
    expect(d.es['Auto in {n} s']).not.toMatch(/solo/i);
    for (const k of ['Hold to stop', 'Stop the song for everyone', 'Stop the count-in']) expect(d.es[k].toLowerCase(), k).toContain(d.es.Stop.toLowerCase());
  });
});
