import { afterAll, describe, expect, it, vi } from 'vitest';
import { SOURCE } from '../../academy/content/source';
import type { AreaText, Article, Block } from '../../academy/content/types';
import it_ from '../../academy/content/i18n/it';
import es from '../../academy/content/i18n/es';
import fr from '../../academy/content/i18n/fr';
import de from '../../academy/content/i18n/de';
import pt from '../../academy/content/i18n/pt';
import dictIt from './i18n/locales/it';
import dictEs from './i18n/locales/es';
import dictFr from './i18n/locales/fr';
import dictDe from './i18n/locales/de';
import dictPt from './i18n/locales/pt';
import { TOUR_STRINGS } from './i18n/locales/tour';
import { WHATS_NEW_STRINGS } from './i18n/locales/whatsNew';
import { ACADEMY_STRINGS } from './i18n/locales/academy';
import { RIDER_STRINGS } from '../rider/strings';
import { DEPUTY_STRINGS } from '../deputy/strings';
import { QUOTE_STRINGS } from '../quote/strings';

// The guide of January 2, 2027: with the plans' articles too, which come by themselves on the 1st (academy/content/switches.ts).
vi.hoisted(() => vi.setSystemTime(new Date('2027-01-02T17:00:00Z')));
afterAll(() => void vi.useRealTimers());

// The Academy names buttons and labels as **Label**. Every label of every guide
// must be the one the app shows, in that language: the English source of a
// t('…') in the app, and in a translation the text the app's own locale file
// gives for it (the English one where the app has no translation).
// Written after the release audit of 11-23: guides published from the plan
// named controls the app never had ("Starts 2 beats early", "Sync lines").
// Until 12-26 it read a list of guides; now it reads them all, and what a label
// needs beyond that is written down here, label by label.

/**
 * Labels the app builds without a t('…') of their own, or shows untranslated.
 * Each one is checked by hand against the place named beside it.
 */
const BUILT_IN_CODE = new Set([
  'Free', // planText planName: the plans' names, the same in every language
  'Pro',
  'Bandleader',
  'BPM', // BpmField: the field's label is the same in every language
  'CSV', // RiderStage: the input list's export button, the same in every language
  'Zelle', // statementPdf.ts payoutMethodLabels: brand names, the same in every language
  'Venmo',
  'PayPal',
  '48V', // InputListEditor: the switch reads 48V in every language (its aria-label is “48V phantom power”)
  'Apple', // sign in and sign up: the two brands
  'Google',
  'SMS',
  'Google Play', // the store, and the key as a player reads it (songKey: "D +2")
  'D +2',
  '+', // round icon buttons: the plus, the dots, the question mark (Icon)
  '⋯',
  '…',
  '?',
]);

/**
 * Labels the guide shows as they look with something in them ("Enable Face ID?"),
 * and the app's text each one is ("Enable {name}"). Also a text named without
 * the date, the band or the count it ends or starts with ("Open until").
 */
const FILLED: Record<string, string | string[]> = {
  'On Pro, paid by another admin.': 'On {plan}, paid by another admin.',
  'Add songs to Set …': 'Add songs to {set}',
  'In Set …': 'In {set}',
  'Moves from Set …': 'Moves from {set}',
  'Set … options': '{set} options',
  'Enable Face ID?': 'Enable {name}?',
  'Enable Fingerprint?': 'Enable {name}?',
  'Switch Face ID': 'Switch {name}',
  'Use Face ID': 'Use {name}',
  'Use Face ID for this account?': 'Use {name} for this account?',
  'Use Fingerprint': 'Use {name}',
  'You joined': 'You joined {band}',
  'This invite is for': 'This invite is for {email}',
  'This is from': 'This is from {band}',
  'Switch to': 'Switch to {band}',
  'Send to {client}': 'Send to {name}',
  'Invite {email}': 'Invite {name}',
  'Dec 12 has a gig': '{day} has a gig',
  'Marta’s': '{name}’s',
  'Use Marta’s': 'Use {name}’s',
  "Your answer is saved. Emma wasn't told yet.": "Your answer is saved. {name} wasn't told yet.",
  'Remind from Jan 8': 'Remind from {date}',
  'Reminded at 3:10 PM': 'Reminded at {time}',
  'Offline · updated 7:05 PM': 'Offline · updated {when}',
  'No internet · updated 7:05 PM': 'No internet · updated {when}',
  'Saved copy from 7:05 PM': 'Saved copy from {when}',
  'yesterday 7:05 PM': 'yesterday {time}',
  'Open until': 'Open until {date}',
  'Continuing your draft from': 'Continuing your draft from {date}',
  'You have an unsaved draft from': 'You have an unsaved draft from {date}.',
  'From band HQ:': 'From band HQ: {place}',
  'Play 2:58': 'Play {time}',
  EACH: '{amount} EACH',
  // Only how these two start: the count, and the amount with the rest of the sentence, come after.
  'Audio ready': 'Audio ready {ready}/{total}',
  // The band's country decides (QuoteCreationWizard: tax()): each language names its own.
  'Sales tax rate': ['Sales tax rate', 'VAT rate'],
  'Sales tax exempt': ['Sales tax exempt', 'VAT exempt'],
};

/**
 * Lines the app puts together from two texts, that also have an old text of their own in the
 * dictionaries: the texts it really writes, by hand against the place named beside them.
 */
const PIECES: Record<string, string[]> = {
  'Your turn · {count}': ['Your turn'], // YourTurnList: the words, then the count that rolls
  'Gig · Draft': ['Gig', 'Draft · saved {date}'], // HomeView: a draft's line
  'Rehearsal · Draft': ['Rehearsal', 'Draft · saved {date}'],
};

/** Labels, guide by guide, that no dictionary of src/ has. Each one is checked by hand against the place named beside it. */
const ELSEWHERE: Record<string, string[]> = {
  // The gig's public page is the site's, in English, Italian and Spanish only (site/src/core/publicGig.ts).
  'share-a-gig': ['Add to calendar', 'Google Calendar', 'Open in Maps', 'This gig is not public.', 'bandwith.fun/g/'],
  // Notifications the server writes (bw_trg_event_changed), put in each language by src/lib/i18n/builtins.ts.
  'edit-a-gig': ['Gig updated'],
  'delete-a-gig': ['Gig cancelled'],
  // The free setlist maker of the site (site/src).
  'build-a-setlist': ['Bring it to BandWith'],
  // The plan's name, the same in every language; "Free" in the dictionaries is a price and a day.
  'several-bands': ['Free'],
  // An example of a band's own service, with its price (QuoteCreationWizard, GigLineup).
  'gig-lineup-and-fees': ['+ Sound ($300)'],
  // What a person types: **bold**.
  'lyrics-and-chords-format': ['bold'],
  // First words of "At least {amount}: every option includes the extras on this quote."
  'quote-billing-and-terms': ['At least'],
  // First words of "Still a draft: only you can see it. Members aren't notified…"
  'gig-drafts': ['Still a draft: only you can see it.'],
};

const ACADEMY: Record<string, AreaText[]> = { it: it_, es, fr, de, pt };
type Lang = 'it' | 'es' | 'fr' | 'de' | 'pt';
/** As the app merges them (i18n/index.ts): the guide's links, the tour and What's new keep their texts apart. */
const DICTS = Object.fromEntries(
  Object.entries({ it: dictIt, es: dictEs, fr: dictFr, de: dictDe, pt: dictPt } as Record<Lang, Record<string, string>>).map(([l, dict]) => [
    l,
    { ...ACADEMY_STRINGS[l as Lang], ...TOUR_STRINGS[l as Lang], ...WHATS_NEW_STRINGS[l as Lang], ...dict },
  ]),
) as Record<string, Record<string, string>>;
/**
 * The pages people open without the app (/rider.html, /deputy.html, /quote.html)
 * have their own dictionaries: their English texts are labels too, and each
 * language's text is what the venue, the sub or the client reads.
 */
type PageTexts = Record<string, Record<string, unknown>>;
const PAGES = [RIDER_STRINGS, DEPUTY_STRINGS, QUOTE_STRINGS] as unknown as PageTexts[];
const PAGE_TEXTS: Record<string, [english: string, shown: string][]> = Object.fromEntries(
  ['en', ...Object.keys(DICTS)].map((lang) => [
    lang,
    PAGES.flatMap((page) => Object.entries(page.en).flatMap(([id, text]) => (typeof text === 'string' ? [[text, String(page[lang][id])] as [string, string]] : []))),
  ]),
);

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*', '!/src/**/__tests__/**', '!/src/lib/i18n/locales/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const APP_CODE = Object.values(SOURCES).join('\n');
/**
 * The app's texts as its code writes them. A dictionary keeps a text long after the screen that showed it
 * is gone: the guide still said "FROM LAST TIME" when the rehearsal's page had lost that heading, and
 * the key was still there to vouch for it (12-27). Comments don't count: they name what was there before.
 */
const UNCOMMENTED = APP_CODE.replace(/(^|[\s{([,;])\/\*[\s\S]*?\*\//g, '$1 ').replace(/(^|\s)\/\/[^\n]*/g, '$1').replace(/\\(['"`])/g, '$1').replace(/\\u2019|’/g, "'");
const written = (text: string) => ["'", '"', '`'].some((q) => UNCOMMENTED.includes(q + text + q));

function texts(b: Block): string[] {
  switch (b.type) {
    case 'p':
    case 'note':
      return [b.text];
    case 'steps':
    case 'list':
      return [b.title ?? '', ...b.items];
    case 'roles':
    case 'devices':
      return b.rows.map((r) => r.text);
    case 'shot':
      return [b.caption];
    case 'table':
      return [...b.head, ...b.rows.flat()];
    case 'symbols':
      return [b.title ?? '', ...b.rows.flatMap((r) => [r.what, r.text])];
  }
}

/** Every **Label** of a guide, in order, without the required-field escape. */
const labelsOf = (a: Pick<Article, 'body'>): string[] =>
  a.body
    .flatMap(texts)
    .flatMap((s) => [...s.matchAll(/\*\*([^*]+?)\*\*/g)].map((m) => m[1].replace(/\\$/, '').trim()));

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * "Starts on beat {n}" as a pattern: "Starts on beat 4" matches, n = "4".
 * A placeholder is filled only by a number, by the guide's own "…" for a name
 * it can't know ("Go to …" is "Go to {title}"), or by a counted phrase that is
 * itself a text of the app ("You’re offline · 2 changes waiting for signal" is
 * "You’re offline · {changes} waiting for signal" with "{count} changes"), so
 * "{name} paid" never vouches for a made-up label.
 */
function fill(key: string, label: string): Record<string, string> | null {
  const names: string[] = [];
  const source = escape(key).replace(/\\\{(\w+)\\\}/g, (_m, name: string) => {
    names.push(name);
    return '(.+?)';
  });
  const m = label.match(new RegExp(`^${source}$`));
  if (!m) return null;
  const vars: Record<string, string> = {};
  names.forEach((name, i) => (vars[name] ??= m[i + 1]));
  return Object.values(vars).every((v) => plain(v) || (counted(v) && v.length < label.length && sourcesOf(v).length > 0)) ? vars : null;
}
/** A number, or the guide's "…". */
const plain = (value: string) => /^(\d+|…)$/.test(value);
/** "2 changes": a number and its noun, to be found among the app's texts. */
const counted = (value: string) => /^\d+ \S/.test(value);

/** The guide writes ’ where some of the app's texts have a straight one: the same label. */
const same = (s: string) => s.replace(/’/g, "'");
/** Dictionary keys without their "|context" (it.ts: "Start|follow", "Size|text pill"). */
const bare = (key: string) => same(key.replace(/\|[a-z ]+$/, ''));
/** What each text of the app reads in each language, every context together. */
const SHOWN: Record<string, Map<string, string[]>> = Object.fromEntries(
  Object.keys(DICTS).map((lang) => {
    const all = new Map<string, string[]>();
    for (const [k, v] of [...Object.entries(DICTS[lang]), ...PAGE_TEXTS[lang]]) all.set(bare(k), [...(all.get(bare(k)) ?? []), same(v)]);
    return [lang, all];
  }),
);
const KEYS = [...SHOWN.it.keys()];

const PATTERN_KEYS = KEYS.filter((k) => k.includes('{'));

/** The English source(s) of a label: the key itself, or a key with placeholders it fills. */
function sourcesOf(label: string): { key: string; vars: Record<string, string> }[] {
  const text = same(label);
  if (SHOWN.it.has(text)) return [{ key: text, vars: {} }];
  return PATTERN_KEYS.flatMap((key) => {
    const vars = fill(key, text);
    return vars ? [{ key, vars }] : [];
  });
}

/** What the app shows for an English label in a language (every context variant counts). */
function shownIn(lang: string, label: string): string[] {
  const out = new Set<string>();
  for (const { key, vars } of sourcesOf(label)) {
    for (const v of SHOWN[lang].get(key) ?? []) {
      // A counted phrase inside is shown in its own translation ("2 modifiche").
      let shown = [v];
      for (const [name, value] of Object.entries(vars)) {
        const with_ = plain(value) ? [value] : shownIn(lang, value);
        shown = shown.flatMap((s) => with_.map((w) => s.split(`{${name}}`).join(w)));
      }
      shown.forEach((s) => out.add(s));
    }
  }
  // No translation in the app: it shows the English one.
  return out.size ? [...out] : [same(label)];
}

/** Two of the app's texts shown together: "Possible gig · Quote not sent yet", "SETLIST / MONEY". */
const JOINT = / (?:·|\/|›) /;
/** A label of FILLED is its app text with anything in the placeholders, or without the one at its end or start. */
function isFilled(text: string, label: string): boolean {
  const whole = escape(text).replace(/\\\{\w+\\\}/g, '.+?');
  const cut = escape(text.replace(/^\{\w+\}\s*/, '').replace(/(?:[\s·:/]*\{\w+\})+\.?$/, ''));
  return new RegExp(`^(?:${whole}|${cut}\\s*:?)$`).test(same(label));
}
/** The app's texts a FILLED label is. */
const filledFrom = (label: string): string[] => (label in FILLED ? [FILLED[label]].flat().map(same) : []);
/** The planner's buttons: a plus and the word, "+ Gig". */
const PLUS = /^\+ (?=\S)/;
/** Is this English label a text the app shows? */
const known = (label: string): boolean =>
  !!sourcesOf(label).length ||
  filledFrom(label).some((key) => SHOWN.it.has(key) && isFilled(key, label)) ||
  (PLUS.test(label) && known(label.replace(PLUS, ''))) ||
  (JOINT.test(label) && label.split(JOINT).every((p) => plain(p) || known(p)));
/** Is this the app's text for that English label, in that language? */
function translates(lang: string, label: string, text: string): boolean {
  if (sourcesOf(label).length && shownIn(lang, label).includes(same(text))) return true;
  if (filledFrom(label).some((key) => (SHOWN[lang].get(key) ?? [key]).some((s) => isFilled(s, text)))) return true;
  if (PLUS.test(label) && PLUS.test(text)) return translates(lang, label.replace(PLUS, ''), text.replace(PLUS, ''));
  if (JOINT.test(label)) {
    const [ps, ts] = [label.split(JOINT), text.split(JOINT)];
    return ps.length === ts.length && ps.every((p, i) => (plain(p) ? p === ts[i] : translates(lang, p, ts[i])));
  }
  return BUILT_IN_CODE.has(label) && label === text;
}
/** Labels a guide may have without a text in the app: written down above, one by one. */
const byHand = (id: string, label: string): boolean => !!ELSEWHERE[id]?.includes(label);

/** Is what a label says still written in the app's code? With all its parts, if it is made of more texts. */
const said = (label: string): boolean => {
  if (PIECES[label]) return PIECES[label].every(written);
  const text = same(label);
  // "Set 1" has a text of its own and is "Set {n}" too: either will do.
  const keys = [...sourcesOf(label).map((s) => s.key), ...PATTERN_KEYS.filter((k) => fill(k, text)), ...filledFrom(label)];
  if (keys.length) return keys.some(written);
  if (PLUS.test(label)) return said(label.replace(PLUS, ''));
  return JOINT.test(label) && label.split(JOINT).every(said);
};

const english = new Map(SOURCE.flatMap((m) => m.articles.map((a) => [a.id, a] as const)));

describe('Academy labels are the app’s labels', () => {
  it('nothing is kept here that no guide says any more', () => {
    const said = new Set([...english.values()].flatMap(labelsOf));
    expect(Object.keys(FILLED).filter((l) => !said.has(l))).toEqual([]);
    const here = (id: string, l: string) => english.has(id) && labelsOf(english.get(id)!).includes(l);
    expect(Object.entries(ELSEWHERE).flatMap(([id, ls]) => ls.filter((l) => !here(id, l)).map((l) => `${id}: ${l}`))).toEqual([]);
  });

  it('English: every label of every guide is a text the app shows', () => {
    const unknown: string[] = [];
    for (const [id, guide] of english) {
      for (const label of labelsOf(guide)) {
        if (BUILT_IN_CODE.has(label) ? !APP_CODE.includes(label) : !byHand(id, label) && !known(label)) unknown.push(`${id}: “${label}”`);
      }
    }
    expect(unknown).toEqual([]);
  }, 60_000);

  it('English: every label is still in the app’s code, not only in its dictionaries', () => {
    const gone = new Set<string>();
    for (const [id, guide] of english) {
      for (const label of labelsOf(guide)) {
        if (!byHand(id, label) && !BUILT_IN_CODE.has(label) && !said(label)) gone.add(`${id}: “${label}”`);
      }
    }
    expect([...gone]).toEqual([]);
  }, 60_000);

  // "Open in Maps" is on the pages for people without the app. In the app it is "Directions", Sub gigs too.
  it('the way there is "Directions" wherever the guide is about the app', () => {
    const outside = ['share-a-gig', 'deputies-on-a-gig', 'deputy-reply-page'];
    expect([...english].filter(([id, g]) => !outside.includes(id) && labelsOf(g).includes('Open in Maps')).map(([id]) => id)).toEqual([]);
  });

  it.each(Object.keys(ACADEMY))('%s: every label of every guide is the app’s translation', (lang) => {
    const translated = new Map(ACADEMY[lang].flatMap((m) => m.articles.map((a) => [a.id, a] as const)));
    const wrong: string[] = [];
    for (const [id, guide] of english) {
      // Each English label's translation must be there, as often as the label is.
      const left = labelsOf(translated.get(id)!);
      let elsewhere = 0;
      for (const label of labelsOf(guide)) {
        const at = left.findIndex((l) => translates(lang, label, l));
        if (at >= 0) left.splice(at, 1);
        else if (byHand(id, label)) elsewhere += 1;
        else wrong.push(`${id}: “${label}” should read “${filledFrom(label).concat(label).flatMap((l) => shownIn(lang, l)).join('” or “')}”`);
      }
      // What is left can only be a label said once more, or those of places without a dictionary, one each.
      const extra = left.filter((l) => !labelsOf(guide).some((label) => translates(lang, label, l)));
      if (extra.length > elsewhere) wrong.push(`${id}: “${extra.join('”, “')}”: not the app’s text for any label of the English guide`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});

// The handbook names labels in English in both editions, as <b class="ui">…</b>.
// In the sections of these guides every one must be a text the app shows:
// the 11-23 release left "Live · BT", "· BT" and two messages the app no
// longer has in the Stage sections, in both editions.
describe('Handbook labels are the app’s labels', () => {
  /** Sections checked label by label. Add one once its labels are verified against the app. */
  const HANDBOOK_CHECKED = [
    'stage-click',
    'song-live-settings',
    'count-in',
    'follow-the-tempo',
    'delete-a-rehearsal',
    'lead-stage-mode',
    'follow-in-stage-mode',
    'stage-bluetooth-sync',
    'changes-without-signal',
    'rider-and-stage',
    'input-list-for-the-engineer',
    'stage-units',
    'fee-and-payouts-on-a-gig',
    'gig-expenses-and-mileage',
    'stage-plot-risers-and-power',
    'tech-pack-and-day-of-show',
    'venue-rider-page',
    'how-a-musician-was-paid',
    'my-money',
    'band-rider',
    'monitor-mixes',
    'venue-answers-the-rider',
    'invoice-and-receipt',
    'money-overview',
    'exports-and-year-end',
  ];
  const HANDBOOK = import.meta.glob<string>(['/docs/handbook/en/*.html', '/docs/handbook/it/*.html'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  /** An article's section: from its heading to the next heading. */
  function section(lang: string, id: string): string | null {
    for (const [file, html] of Object.entries(HANDBOOK)) {
      if (!file.startsWith(`/docs/handbook/${lang}/`)) continue;
      const at = html.indexOf(`id="art-${id}"`);
      if (at < 0) continue;
      const rest = html.slice(at);
      const end = rest.search(/<h[23][ >]/);
      return end < 0 ? rest : rest.slice(0, end);
    }
    return null;
  }

  it.each(['en', 'it'])('%s edition: every label of the checked sections is a text the app shows', (lang) => {
    const unknown: string[] = [];
    for (const id of HANDBOOK_CHECKED) {
      const html = section(lang, id);
      if (html === null) {
        unknown.push(`${id}: no section`);
        continue;
      }
      const labels = [...html.matchAll(/<b class="ui">(.*?)<\/b>/g)].map((m) => decode(m[1]));
      // A section with no label at all is one this check can't read.
      if (!labels.length) unknown.push(`${id}: no label found`);
      for (const label of labels) {
        if (BUILT_IN_CODE.has(label) ? !APP_CODE.includes(label) : !known(label)) unknown.push(`${id}: “${label}”`);
      }
    }
    expect(unknown).toEqual([]);
  });
});

// Text written before a feature was finished was fenced with "<draft …>"
// markers, and shipped that way. Nothing published may carry one.
describe('Academy and handbook carry no draft marker', () => {
  const FILES = import.meta.glob<string>(['/academy/content/**/*.ts', '/docs/handbook/en/*.html', '/docs/handbook/it/*.html'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  it('reads the guide and both handbook editions', () => {
    const names = Object.keys(FILES);
    expect(names.filter((f) => f.startsWith('/academy/content/')).length).toBeGreaterThan(40);
    expect(names.filter((f) => f.startsWith('/docs/handbook/')).length).toBeGreaterThan(20);
  });

  it('no "<draft" marker and no draft note is left', () => {
    const found = Object.entries(FILES).flatMap(([file, src]) =>
      src
        .split('\n')
        .map((line, i) => ({ line, n: i + 1 }))
        .filter(({ line }) => /<\/?draft\b/.test(line) || /class="note draft"/.test(line))
        .map(({ n }) => `${file}:${n}`),
    );
    expect(found).toEqual([]);
  });
});
