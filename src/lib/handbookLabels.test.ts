import { describe, expect, it } from 'vitest';

// The handbook (docs/handbook) names buttons and labels in English, in both editions, as
// <b class="ui">Label</b>. academyLabels.test.ts reads the sections of a few guides letter by
// letter; this one asks every label of the book for one thing: that the words are still in the
// app. Written 12-26: the book still had the composer's numbered cards, "Residency / One night",
// "Total docs" and "Clear all notifications?", weeks after the app had dropped them.
const BOOK = import.meta.glob<string>(['/docs/handbook/en/*.html', '/docs/handbook/it/*.html'], { query: '?raw', import: 'default', eager: true });
const CODE = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx}', '!/src/**/*.test.*', '!/src/**/__tests__/**', '!/src/lib/i18n/locales/**', '/supabase/functions/**/*.ts', '/site/src/core/*.ts'],
  { query: '?raw', import: 'default', eager: true },
);

/** Notices are written in the database: read only for the words the app itself doesn't have. */
const SQL = import.meta.glob<string>('/supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true });

const same = (s: string) =>
  s
    .replace(/\\u2019/g, "'")
    .replace(/\\(['"])/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&apos;|[’‘]/g, "'")
    .replace(/\s+/g, ' ');
/** As written, and with the capitals put aside. */
const both = (files: Record<string, string>) => {
  // Without the comments: they name what was there before.
  const cased = same(Object.values(files).join('\n').replace(/(^|[\s{([,;])\/\*[\s\S]*?\*\//g, '$1 ').replace(/(^|\s)\/\/[^\n]*/g, '$1'));
  return { cased, plain: cased.toLowerCase() };
};
const code = both(CODE);
const sql = both(SQL);
/** A label all in capitals is a heading: the book said "FROM LAST TIME" when only a sheet's "From last time" was left (12-27). */
const heading = (w: string) => /[A-Z]{3}/.test(w) && w === w.toUpperCase();

/** The words stand in the text as a text of their own: a quote, a tag or a placeholder on one side at least. */
function standsIn(text: string, w: string): boolean {
  for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) {
    const a = text[i - 1] ?? '"';
    const b = text[i + w.length] ?? '"';
    if (/["'`>|{ }]/.test(a) && /["'`<|{ }.:?,!]/.test(b) && (/["'`>|]/.test(a) || /["'`<|]/.test(b))) return true;
  }
  return false;
}
const seen = new Map<string, boolean>();
function inCode(words: string): boolean {
  const w = same(words).trim();
  if (!w) return true;
  if (!seen.has(w)) seen.set(w, heading(w) ? standsIn(code.cased, w) || standsIn(sql.cased, w) : standsIn(code.plain, w.toLowerCase()) || standsIn(sql.plain, w.toLowerCase()));
  return seen.get(w)!;
}
/** "3 cleared.", "Settings › Notifications", "Lineup {count}/{total}": the words around numbers, names and dots. */
const known = (label: string) =>
  inCode(label) ||
  label
    .replace(/[“”]/g, '')
    .split(/\{\w+\}|…| · |\d+| › |\$/)
    .map((x) => x.trim())
    .filter((x) => x.length > 2)
    .every((x) => x !== label && inCode(x));

/** Built from pieces, or an example with a made-up name: checked by hand against the app. */
const EXAMPLES = new Set<string>([
  // The phone fills in Face ID or Touch ID; the fingerprint is Android's own word.
  'Use Face ID', 'Use Face ID for this account?', 'Switch Face ID', 'Use Fingerprint', 'Enable Fingerprint?',
  // A name, a date or an amount of the example, in a sentence of the app.
  'Leo M. invited you to join Velvet Static', 'Wedding - Emma Parker', 'This one goes out in 40 s. Keep this screen open.',
  'Maya Chen chose Premium while you were editing. The total is now $6,200.', '+ Sound ($300)', 'New notes: Rooftop Session', 
  '“Setlist updated · <setlist>”', '“Song updated · <song>”',
  'Marta’s', 'Use Marta’s', '“Leo M. changed: key, tempo.”', '“Leo M.: 2 songs moved, 1 added.”', '“Leo M.: 1 song moved, 1 added.”', '“2 songs moved, 1 added”',
  'Moves from Set …', 'Remind from Jan 8', 'Reads charts, has own gear',
  "You're confirmed: {gig}", '{count} items need a look · check it before {gig}.', 'On Pro, paid by another admin.', 'Vote by Fri, Dec 11, 6 PM',
  'Stage plan.pptx is 8 MB. The limit is 5 MB.', 'Sent Nov 10 · not opened yet', 'Marked as signed Nov 20 · no signed copy yet',
  'Enable Face ID?', 'Add songs to Set …', "Your answer is saved. Emma wasn't told yet.", 'D +2', '“Setlist updated · <gig>”', 'Offline · content from …', 'EVERY TUESDAY',
  // ContractDocument puts the two together; AskDeputySheet has the word alone on its line.
  'Viewed Nov 14 · not signed yet', 'SMS',
  // The plus is the button's icon.
  '+ Gig', '+ Rehearsal',
  // Two or more labels named together.
  'OVERVIEW / SETLIST / RIDER & STAGE / MONEY', 'title, venue, city, client',
  // Built from pieces, or written by the server, by an invitation page or by the site.
  "The client said yes: Confirm as gig to put it on everyone's calendar.",
  "isn't valid any more", 'Rehearsal updated', 'Bring it to BandWith', 'Portala in BandWith', '•••', 'così',
]);

const labels = (html: string) =>
  [...html.matchAll(/<b class="ui">([\s\S]*?)<\/b>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' '),
  );

describe('the handbook names what the app has', () => {
  it.each(['en', 'it'])('%s edition: the words of every label are in the app', (lang) => {
    const gone = new Set<string>();
    for (const [file, html] of Object.entries(BOOK)) {
      if (!file.startsWith(`/docs/handbook/${lang}/`)) continue;
      for (const label of labels(html)) if (!EXAMPLES.has(label) && !known(label)) gone.add(`${file.split('/').pop()}: “${label}”`);
    }
    expect([...gone]).toEqual([]);
  }, 60_000);

  it('no exception for words the app has', () => {
    expect([...EXAMPLES].filter(known)).toEqual([]);
  }, 60_000);

  it('every example is still in the book', () => {
    const all = new Set(Object.values(BOOK).flatMap(labels));
    expect([...EXAMPLES].filter((x) => !all.has(x))).toEqual([]);
  });

  // The Italian edition names the buttons in English, and says everything else with the words of locales/WORDS.md.
  it('the Italian edition says the app’s Italian words', () => {
    const left = /\bsetlist\b|\bstage plot\b|capobanda|\bbandleader\b|partitur|lista ingressi|\bconcert[oi]\b|\blineup\b|\bvostr[aoie]\b/i;
    /** The plan is called Bandleader; the glossary gives the English word first; a gig's four tabs named in a row. */
    const fine = /Bandleader|<dt>|OVERVIEW \/ SETLIST/;
    const off: string[] = [];
    for (const [file, html] of Object.entries(BOOK)) {
      if (!file.startsWith('/docs/handbook/it/')) continue;
      html.split('\n').forEach((line, i) => {
        const text = line.replace(/<b class="ui">.*?<\/b>/g, ' ').replace(/<[^>]+>/g, (t) => (t === '<dt>' ? t : '')).replace(/[“"«][A-Z][^”"»]*[”"»]/g, ' ');
        if (left.test(text) && !fine.test(text)) off.push(`${file.split('/').pop()}:${i + 1} ${text.trim().slice(0, 120)}`);
      });
    }
    expect(off).toEqual([]);
  });
});
