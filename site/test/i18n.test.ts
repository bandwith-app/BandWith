/**
 * Site languages (EN default, IT at /it/, ES at /es/).
 * - Every built page in IT and ES has no English left (the dictionaries cover every unit).
 * - Translations keep their markup and placeholders.
 * - Country → language rules; links; the head (lang, canonical, hreflang, og:locale).
 * - Every whole sentence a script writes (string literals in src/ui) has a translation.
 * What scripts write at runtime, rendered: e2e/site/i18n-runtime.spec.ts.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { PAGES, SITE_ROOT, englishPage } from '../tools/pages';
import { finalizePage, translatorFor, type Misses } from '../tools/i18n';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { makeTranslator, translateTree } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { basePath, langOfPath, localizeHref, pathIn } from '../src/i18n/langs';
import { languageFor, suggestion, placeName } from '../src/i18n/suggest';
import { SLOTS, OTHERS } from '../src/ui/demos/rehearsals-polls';
import { HERO_FACES } from '../src/content/homeData';

const FILES = Object.values(PAGES);

/**
 * The text pieces of every string literal in the site's scripts: template
 * parts between ${…} and text between tags. Only what reads as words for a
 * visitor (a capital or a sentence end, a space), not code (keys, selectors, CSS).
 */
function scriptText(): Map<string, string> {
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
    const p = path.join(d, f);
    // pdf.ts writes a PDF's own language (/Type /Page…): the words on the sheet come from each maker's sheet.ts.
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') && !p.endsWith(path.join('maker', 'pdf.ts')) ? [p] : [];
  });
  const out = new Map<string, string>();
  // 12-26: who a sub is on the Privacy page is written by a script from content/, and stayed English.
  for (const f of [...walk(path.resolve(__dirname, '../src/ui')), path.resolve(__dirname, '../src/content/roles.ts')]) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g)) {
      const lit = (m[1] ?? m[2]).replace(/\\'/g, "'");
      const whole = m[1] != null || !lit.includes('${');
      for (const seg of lit.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/)) {
        for (let piece of seg.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').split(/<[^>]+>/)) {
          piece = piece.replace(/\s+/g, ' ').trim();
          if (!/[a-z]{2}/.test(piece) || !/\s|^[A-Z]/.test(piece)) continue;
          if (/[{};=\\]|=>|^[a-z-]+(__[a-z-]+)?$|^[a-z]+\.[a-z]|rgba|cubic-bezier|max-width|px|^[.([#,:·”“"'>)-]|[(·:“"]$/.test(piece)) continue;
          if (/^(Arrow\w+|End|Enter|Escape|Home|Tab|Backspace|Delete|Content-Type)$/.test(piece)) continue;
          // A piece of a sentence built around a value: the rendered sentence is checked in the browser.
          if (/^[a-z]/.test(piece) && (!whole || !/[.!?]$/.test(piece))) continue;
          if (!out.has(piece)) out.set(piece, path.basename(f));
        }
      }
    }
  }
  return out;
}

/** Sentence starts and ends around a value, and code that reads like words. */
const NOT_SENTENCES = new Set([
  'Gig confirmed by', 'Sara’s phone · her own fee,', 'Ivo answered · Leo reads', 'Leo asked',
  'Leo canceled the request · Ivo reads', 'Accepted by', 'Client opens the link · Leo’s quote moves to', 'Leo taps',
  'Message sent · Leo’s quote moves to', 'Leo taps Lock in on', 'Rehearsal locked in for', 'Sara can make', 'Sara takes back',
  'Key of', 'Original key,', 'Your screen is back in', 'Your screen: key of', 'Beta 52', 'We’ll write to', 'You’re', 'You’re already',
  'Leo →', '% from the left,', '% from the back', 'Auto in', '14px sans-serif', 'PDF ready, on', 'Moved to', 'Place', 'Write a whole number from', 'Break,', 'Length, song', 'BPM on every phone', 'BPM over Bluetooth · the web app misses it', 's phone (admin) and Ivo M.',
]);

describe('text written by scripts', () => {
  const pieces = [...scriptText()].filter(([p]) => !NOT_SENTENCES.has(p));
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    test(`${lang}: every sentence in src/ui and the roles has a translation`, () => {
      const t = makeTranslator(lang, dict, SAME);
      const missing = pieces.filter(([p]) => !t.skip(p) && t.text(p) == null).map(([p, f]) => `${f}: ${p}`);
      expect(missing).toEqual([]);
    });
  }

  // The rehearsal poll writes sentences with any set of its dates: the top picks (in date order)
  // and Sara's votes (in the order she tapped them). Every one of them has a translation.
  const longs = SLOTS.map((x) => x.long);
  const join = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const subsets = longs.flatMap((_, i) => longs.slice(i + 1).map((b) => [longs[i], b])).concat([[...longs]], longs.map((l) => [l]));
  const orders = (a: string[]): string[][] => (a.length < 2 ? [a] : a.flatMap((x, i) => orders(a.filter((_, j) => j !== i)).map((r) => [x, ...r])));
  const pollSentences = [
    ...subsets.map((s) => `Top pick so far: ${join(s)}. Tap Done when you’re set, or change your dates.`),
    ...subsets.filter((s) => s.length > 1).map((s) => `Now you hold Leo’s phone. Tap Lock in next to the Top pick (${join(s)} are tied: his call).`),
    ...subsets.flatMap(orders).map((s) => `Sara is done · ${join(s)}`),
    // Tom and Lena P. answer a few seconds into the demo: a visitor who waits reads both.
    ...OTHERS.filter((v) => v.at !== undefined).map((v) => `${v.name} voted · ${join(v.picks.map((i) => longs[i]))} · live on both phones`),
  ];
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    test(`${lang}: the rehearsal poll's sentences with every set of dates`, () => {
      const t = makeTranslator(lang, dict, SAME);
      expect(pollSentences.filter((p) => t.text(p) == null)).toEqual([]);
    });
  }
});

// 12-24: "{x} · {num} BPM", added for the setlist maker's songs, took "Count-in · {n} BPM" on the Live demo: it went back to English.
describe('one pattern never takes the words of another', () => {
  const SLOT = /\{(n|num|usd|x|t|dl|d|md|mo)\}/g, FILL: Record<string, string> = { n: '12', num: '100', usd: '$1,900', x: 'Valerie', t: '8:30 PM', d: 'Tue, Dec 8', dl: 'Tuesday, December 8', md: 'Dec 8', mo: 'December' };
  const said = (key: string) => key.replace(SLOT, (_, s: string) => FILL[s]);
  /** A pattern with no words of its own around its slots, or whose translation is itself. */
  const empty = (key: string, value: string) => key === value || !/\p{L}{2}/u.test(key.replace(SLOT, ' ').replace(/<[^>]*>/g, ' ').replace(/\b(BPM|AM|PM|min)\b/g, ' '));
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    const keys = Object.keys(dict), patterns = keys.filter((k) => k.search(SLOT) >= 0);
    const asked = makeTranslator(lang, dict, SAME), skipped = (k: string) => asked.skip(said(k));
    test(`${lang}: one with no words, or that says the same thing, matches no other entry`, () => {
      const bad = patterns.filter((k) => empty(k, dict[k])).flatMap((k) => {
        const t = makeTranslator(lang, { [k]: dict[k] }), hits = (o: string) => { t.hits.clear(); t.text(said(o)); return t.hits.has(k); };
        return keys.filter((o) => o !== k && hits(o)).map((o) => `"${k}" takes "${o}"`);
      });
      expect(bad).toEqual([]);
    });
    test(`${lang}: every pattern translates its own sentence`, () => {
      // The pattern's own translation around the samples, each written the language's way. One translator for all of them: one apiece took CI over its limit.
      const local = Object.fromEntries(Object.entries(FILL).map(([slot, x]) => [slot, 'nx'.includes(slot) || slot === 'num' ? x : asked.text(x)!]));
      const flat = (x: string | null) => (x ?? '').replace(/\s+/g, ' ').trim();
      const lost = patterns.filter((k) => flat((k.includes('<') ? asked.html : asked.text)(said(k))) !== flat(dict[k].replace(SLOT, (_, slot: string) => local[slot])));
      expect(lost).toEqual([]);
    });
    // What the browser asks first: is this already in the language? A yes for an English sentence leaves it in English.
    test(`${lang}: no English sentence with a translation is taken for one already translated`, () => {
      const left = patterns.filter((k) => said(dict[k]) !== said(k) && skipped(k)).map((k) => `"${k}"`);
      expect(left).toEqual([]);
    });
  }
});

// 12-11: the home's kit prints its pads' faces on a canvas (look3d/home-more.ts KIT), where the
// page check cannot read them: "Every date", "Price a show"… stayed English over "Calendario".
describe('the kit pads on the home', () => {
  const src = readFileSync(path.resolve(__dirname, '../src/look3d/home-more.ts'), 'utf8');
  const kit = src.match(/const KIT = (\[\[.*?\]\]\]);/)?.[1] ?? '';
  const faces = [...kit.matchAll(/'~?([^']+)'/g)].map((m) => m[1]);
  test('the faces are read from the script', () => { expect(faces.length).toBeGreaterThanOrEqual(19); expect(faces).toContain('Every date'); });
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    test(`${lang}: every word on a pad has a translation`, () => {
      const t = makeTranslator(lang, dict, SAME);
      expect(faces.filter((f) => !t.skip(f) && t.text(f) == null)).toEqual([]);
    });
  }
});

// 12-11: the same for the words on the hero pads of the home (content/homeData.ts HERO_FACES) and of
// every feature page (look3d/features.ts): "Nearby", "3 free", "All of it", "Own part" stayed English.
describe('the hero pads', () => {
  const lit = (src: string) => [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'").replace(/^~/, '')).filter((x) => x && x[0] !== '@');
  const home = HERO_FACES.flat().map((x) => x.replace(/^~/, '')).filter((x) => x && x[0] !== '@');
  const feat = readFileSync(path.resolve(__dirname, '../src/look3d/features.ts'), 'utf8').split('\n').filter((l) => /^\s+['\w-]+: \[\[/.test(l)).flatMap((l) => lit(l.slice(l.indexOf('[['))));
  test('the faces are read', () => { expect(home).toContain('Load-in'); expect(feat).toContain('All of it'); });
  // "Free" is a plan's name too, and stays English wherever it is one: on a pad it is a word, with one of its own.
  test('"Free" on a pad is a short word of the language, not the plan’s name', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/look3d/faces.ts'), 'utf8');
    expect(src).toMatch(/x === 'Free' && LANG !== 'en' \? t\('Is free'\)/);
    expect(IT['Is free']).toBe('Libero');
    expect(ES['Is free']).toBe('Libre');
  });
  // 12-23: "All on" (the App page wasn't read), and DEC, MAY and BAR (all capitals pass for a code) stayed English.
  const app = readFileSync(path.resolve(__dirname, '../src/look3d/app-page.ts'), 'utf8').split('\n').filter((l) => l.includes('heroPads([[')).flatMap((l) => lit(l.slice(l.indexOf('[['))));
  test('the App page’s pads and the words in capitals have a translation', () => {
    expect(app).toContain('All on');
    const caps = [...new Set([...home, ...feat])].filter((x) => /^[A-Z]{3,}$/.test(x) && x !== 'NOV'); // NOV reads the same
    expect(caps).toEqual(expect.arrayContaining(['MAY', 'DEC', 'BAR', 'PAID']));
    for (const dict of [IT, ES]) expect([...caps, 'All on'].filter((x) => !dict[x])).toEqual([]);
    for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
      const t = makeTranslator(lang, dict, SAME);
      expect(app.filter((f) => !t.skip(f) && t.text(f) == null)).toEqual([]);
    }
  });
  // A pad's value agrees with its label: Account · One, Data · Same.
  test('the Devices pads agree, and the gear is counted as on the rest of the page', () => {
    expect([IT.One, ES.One]).toEqual(['Uno', 'Una']);
    expect([IT.Same, ES.Same]).toEqual(['Gli stessi', 'Los mismos']);
    expect([IT['The pay'], ES['The pay']]).toEqual(['Compensi', 'Pagos']);
    for (const dict of [IT, ES]) expect(dict['16 items · 2 kits']).toContain(dict['16 items']);
  });
  for (const [lang, dict] of [['it', IT], ['es', ES]] as const) {
    test(`${lang}: every word on a hero pad has a translation`, () => {
      const t = makeTranslator(lang, dict, SAME);
      expect([...new Set([...home, ...feat])].filter((f) => !t.skip(f) && t.text(f) == null)).toEqual([]);
    });
  }
});

// 12-11: on the Spanish home one date of the agency grid stayed "May 29" among "may 15", "may 22": the page badge's
// value ("<small>May</small>29") read the same without its tags, so the grid's button passed as already Spanish.
test('es: every date of the agency grid has its month in Spanish', () => {
  const dom = new JSDOM(`<main>${[1, 8, 15, 22, 29].map((n) => `<button>May<small>${n}</small></button>`).join('')}</main>`);
  translateTree(dom.window.document.body, makeTranslator('es', ES, SAME));
  expect([...dom.window.document.querySelectorAll('button')].map((b) => b.firstChild!.textContent)).toEqual(['may', 'may', 'may', 'may', 'may']);
});

// 12-11: on the Spanish Live phones a song read "ESTROFA / CHORUS / ESTROFA": half translated.
test('es: the parts of a song are all in Spanish', () => {
  const t = makeTranslator('es', ES, SAME);
  expect(['Verse', 'Chorus', 'Verse 1', 'Verse 2'].map((p) => t.text(p))).toEqual(['Estrofa', 'Estribillo', 'Estrofa 1', 'Estrofa 2']);
});

describe('built pages in Italian and Spanish', () => {
  for (const lang of ['it', 'es'] as const) {
    test(`${lang}: no English left on any page`, () => {
      const misses: Misses = new Map();
      for (const rel of FILES) finalizePage(englishPage(rel), rel, lang, misses);
      expect([...misses.keys()]).toEqual([]);
    }, 60_000); // every page is built here: slow on a busy runner
  }

  test('an Italian page: lang, head, links', () => {
    const html = finalizePage(englishPage('features/money/index.html'), 'features/money/index.html', 'it');
    const doc = new JSDOM(html).window.document;
    expect(doc.documentElement.lang).toBe('it');
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://bandwith.fun/it/features/money/');
    const alt = [...doc.querySelectorAll('link[rel="alternate"]')].map((l) => `${l.getAttribute('hreflang')} ${l.getAttribute('href')}`);
    expect(alt).toEqual([
      'en https://bandwith.fun/features/money/',
      'it https://bandwith.fun/it/features/money/',
      'es https://bandwith.fun/es/features/money/',
      'x-default https://bandwith.fun/features/money/',
    ]);
    expect(doc.querySelector('meta[property="og:locale"]')?.getAttribute('content')).toBe('it_IT');
    // Every site link stays in Italian, apart from the switcher's EN and ES.
    const hrefs = [...doc.querySelectorAll('a[href^="/"]')].filter((a) => !a.closest('[data-lang-switch]')).map((a) => a.getAttribute('href')!);
    expect(hrefs.length).toBeGreaterThan(10);
    expect(hrefs.filter((h) => !h.startsWith('/it/'))).toEqual([]);
    expect([...doc.querySelectorAll('footer [data-lang-switch] a')].map((a) => `${a.textContent} ${a.getAttribute('href')}`))
      .toEqual(['EN /features/money/', 'IT /it/features/money/', 'ES /es/features/money/']);
    expect(doc.title).not.toBe('Fees & payouts · BandWith');
  });

  test('the English page keeps its text and gets the head and the switcher', () => {
    const html = finalizePage(englishPage('index.html'), 'index.html', 'en');
    const doc = new JSDOM(html).window.document;
    expect(doc.documentElement.lang).toBe('en');
    expect(doc.title).toBe('BandWith – Band Management App for Gigs, Rehearsals & Setlists');
    expect(doc.querySelector('footer [data-lang-switch] [aria-current="page"]')?.textContent).toBe('EN');
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://bandwith.fun/');
  });
});

describe('dictionaries', () => {
  const tags = (s: string) => (s.match(/<\/?[a-z][a-z0-9]*/gi) ?? []).map((t) => t.toLowerCase()).sort();
  const holes = (s: string) => (s.match(/\{(n|num|usd|x|t|d)\}/g) ?? []).sort();
  for (const [name, dict] of [['it', IT], ['es', ES]] as const) {
    test(`${name}: markup and placeholders survive, nothing empty`, () => {
      const bad: string[] = [];
      for (const [k, v] of Object.entries(dict)) {
        if (!v.trim()) bad.push(`empty: ${k}`);
        if (tags(k).join() !== tags(v).join()) bad.push(`tags: ${k} → ${v}`);
        if (holes(k).join() !== holes(v).join()) bad.push(`placeholders: ${k} → ${v}`);
      }
      expect(bad).toEqual([]);
    });
  }
  test('Italian and Spanish cover the same text', () => {
    const a = Object.keys(IT).sort();
    const b = Object.keys(ES).sort();
    expect(a.filter((k) => !(k in ES))).toEqual([]);
    expect(b.filter((k) => !(k in IT))).toEqual([]);
  });
});

describe('translator', () => {
  const t = makeTranslator('it', {
    'Run the band.': 'Guida la band.',
    'Play the <em>show.</em>': 'Suona lo <em>show.</em>',
    '{n} of 5 voted': '{n} su 5 hanno votato',
    'Five fees · {usd}': 'Cinque compensi · {usd}',
    'Ask {x}': 'Chiedi a {x}',
    'Deputy': 'Sostituto',
  }, ['Leo M.']);
  const tr = (html: string) => {
    const doc = new JSDOM(`<body>${html}</body>`).window.document;
    translateTree(doc.body, t);
    return doc.body.innerHTML;
  };
  test('sentences with inline markup are one unit', () => {
    expect(tr('<h1><span>Run the band.</span> <span>Play the <em>show.</em></span></h1>')).toBe('<h1><span>Guida la band.</span> <span>Suona lo <em>show.</em></span></h1>');
  });
  test('numbers, amounts and names', () => {
    expect(tr('<p>3 of 5 voted</p>')).toBe('<p>3 su 5 hanno votato</p>');
    expect(tr('<p>Five fees · $1,900</p>')).toBe('<p>Cinque compensi · 1.900 $</p>');
    expect(tr('<b>$2,400</b>')).toBe('<b>2.400 $</b>');
    expect(tr('<button aria-label="Ask Leo M.">Deputy</button>')).toBe('<button aria-label="Chiedi a Leo M.">Sostituto</button>');
    expect(tr('<p>Leo M.</p>')).toBe('<p>Leo M.</p>');
  });
  test('channel numbers at the edge stay out of the sentence', () => {
    const t2 = makeTranslator('es', { 'One poll. Everyone votes.': 'Una encuesta. Todos votan.' });
    const doc = new JSDOM('<body><p class="fix"><span class="fix__ch">CH 04</span>One poll. Everyone votes.</p></body>').window.document;
    translateTree(doc.body, t2);
    expect(doc.body.innerHTML).toBe('<p class="fix"><span class="fix__ch">CH 04</span>Una encuesta. Todos votan.</p>');
    expect([...t2.misses]).toEqual([]);
  });
  test('a name inside a sentence, written by the build, is not a miss when the browser meets it again', () => {
    // The rack's link is "Explore <page>" in the built page; the browser's own translator never produced it.
    const t2 = makeTranslator('es', { 'Explore {x}': 'Descubre {x}', 'Calendar & gigs': 'Calendario y conciertos' });
    const doc = new JSDOM('<body><a href="/es/features/calendar-gigs/"><span>Descubre Calendario y conciertos</span></a><p>Descubre something in English</p></body>').window.document;
    translateTree(doc.body, t2);
    expect(doc.querySelector('span')!.textContent).toBe('Descubre Calendario y conciertos');
    expect([...t2.misses]).toEqual(['Descubre something in English']);
  });
  // 12-11: with scripts on, a <noscript> holds its markup as plain text: the browser read
  // "<p class="ytns"><a …>Guarda il film su YouTube</a></p>" (already translated by the build) as a miss.
  test('a <noscript> the browser sees as text is left alone; the build, which sees its elements, translates it', () => {
    const dom = new JSDOM('<main><noscript></noscript></main>');
    dom.window.document.querySelector('noscript')!.textContent = '<p class="ytns"><a href="https://example.com/">Guarda il film su YouTube</a></p>';
    const live = makeTranslator('it', { 'Watch the film on YouTube': 'Guarda il film su YouTube' }, SAME);
    translateTree(dom.window.document.body, live);
    expect([...live.misses]).toEqual([]);
    const built = new JSDOM('<main><noscript><p><a href="https://example.com/">Watch the film on YouTube</a></p></noscript></main>');
    translateTree(built.window.document.body, live);
    expect(built.window.document.querySelector('noscript a')!.textContent).toBe('Guarda il film su YouTube');
  });

  test('a missing unit is reported, and stays as it was', () => {
    const before = translatorFor('it').misses.size;
    expect(tr('<p>Something nobody wrote down</p>')).toBe('<p>Something nobody wrote down</p>');
    expect(t.misses.has('Something nobody wrote down')).toBe(true);
    expect(before).toBeGreaterThanOrEqual(0);
  });
});

describe('paths and links', () => {
  test('language of a path and the same page in another language', () => {
    expect(langOfPath('/it/features/money/')).toBe('it');
    expect(langOfPath('/es/')).toBe('es');
    expect(langOfPath('/italy/')).toBe('en');
    expect(basePath('/es/get/')).toBe('/get/');
    expect(pathIn('/it/features/stage/', 'en')).toBe('/features/stage/');
    expect(pathIn('/', 'es')).toBe('/es/');
  });
  test('links on a page in a language', () => {
    expect(localizeHref('/get/#waitlist', 'it')).toBe('/it/get/#waitlist');
    expect(localizeHref('/#rack', 'es')).toBe('/es/#rack');
    expect(localizeHref('/shots/x@phone.webp', 'it')).toBe('/shots/x@phone.webp');
    // The Academy's static pages, in the page's language (the bare /academy/ is the app shell, noindex).
    expect(localizeHref('https://app.bandwith.fun/academy/en/a/stage-mode/', 'it')).toBe('https://app.bandwith.fun/academy/it/a/stage-mode/');
    expect(localizeHref('https://app.bandwith.fun/academy/en/a/count-in/', 'es')).toBe('https://app.bandwith.fun/academy/es/a/count-in/');
    expect(localizeHref('https://app.bandwith.fun/academy/en/', 'es')).toBe('https://app.bandwith.fun/academy/es/');
    expect(localizeHref('https://app.bandwith.fun/academy/', 'it')).toBe('https://app.bandwith.fun/academy/it/');
    expect(localizeHref('https://app.bandwith.fun/academy/en/a/stage-mode/', 'en')).toBe('https://app.bandwith.fun/academy/en/a/stage-mode/');
    // Already in a language, or not a page of the guide: untouched.
    expect(localizeHref('https://app.bandwith.fun/academy/it/a/stage-mode/', 'es')).toBe('https://app.bandwith.fun/academy/it/a/stage-mode/');
    expect(localizeHref('https://app.bandwith.fun/academy/llms.txt', 'it')).toBe('https://app.bandwith.fun/academy/llms.txt');
    expect(localizeHref('https://app.bandwith.fun/?start=signup', 'it')).toBe('https://app.bandwith.fun/?start=signup');
    expect(localizeHref('/get/', 'en')).toBe('/get/');
    // The privacy policy exists in Italian and Spanish; the terms are English only.
    expect(localizeHref('https://app.bandwith.fun/legal/privacy.html', 'it')).toBe('https://app.bandwith.fun/legal/privacy-it.html');
    expect(localizeHref('https://app.bandwith.fun/legal/privacy.html', 'es')).toBe('https://app.bandwith.fun/legal/privacy-es.html');
    expect(localizeHref('https://app.bandwith.fun/legal/privacy.html', 'en')).toBe('https://app.bandwith.fun/legal/privacy.html');
    expect(localizeHref('https://app.bandwith.fun/legal/terms.html', 'it')).toBe('https://app.bandwith.fun/legal/terms.html');
  });
});

describe('country → language', () => {
  test('Spanish, Italian and English countries', () => {
    for (const c of ['ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'UY', 'PR']) expect(languageFor({ country: c })).toBe('es');
    for (const c of ['IT', 'SM', 'VA']) expect(languageFor({ country: c })).toBe('it');
    expect(languageFor({ country: 'CH', region: 'TI' })).toBe('it');
    for (const c of ['US', 'GB', 'IE', 'CA', 'AU', 'NZ']) expect(languageFor({ country: c })).toBe('en');
  });
  test('any other country, or none: no suggestion', () => {
    for (const g of [{ country: 'DE' }, { country: 'FR' }, { country: 'CH', region: 'ZH' }, { country: 'BR' }, { country: null }, { country: 'xx1' }]) {
      expect(languageFor(g)).toBeNull();
    }
  });
  test('only when it differs from the page, and never after a choice', () => {
    expect(suggestion({ country: 'ES' }, 'en', null)).toBe('es');
    expect(suggestion({ country: 'ES' }, 'es', null)).toBeNull();
    expect(suggestion({ country: 'US' }, 'en', null)).toBeNull();
    expect(suggestion({ country: 'US' }, 'it', null)).toBe('en');
    expect(suggestion({ country: 'IT' }, 'en', 'no')).toBeNull();
    expect(suggestion({ country: 'IT' }, 'en', 'en')).toBeNull();
    expect(suggestion({ country: 'DE' }, 'it', null)).toBeNull();
  });
  test('the place, written in the suggested language', () => {
    expect(placeName({ country: 'ES' }, 'es')).toBe('España');
    expect(placeName({ country: 'MX' }, 'es')).toBe('México');
    expect(placeName({ country: 'IT' }, 'it')).toBe('Italia');
    expect(placeName({ country: 'US' }, 'en')).toBe('United States');
    expect(placeName({ country: 'CH', region: 'TI' }, 'it')).toBe('Ticino, Svizzera');
  });
});

describe('already in the language (data-i18n-skip)', () => {
  test('a skipped word inside a heading is not read letter by letter as a miss', () => {
    const doc = new JSDOM('<h1><span class="l"><b>Band with</b></span> <span class="l w"><b id="word" data-i18n-skip><span class="ch">u</span><span class="ch">n</span></b></span></h1>').window.document;
    const t = makeTranslator('it', { 'Band with': 'Band con' }, SAME);
    translateTree(doc.querySelector('h1')!, t);
    expect([...t.misses]).toEqual([]);
    expect(doc.querySelector('#word')!.textContent).toBe('un');
  });
  test('the calendar demo’s conflict hint, button inside, translates whole', () => {
    const t = makeTranslator('it', IT, SAME);
    expect(t.html('Nov 8 has a rehearsal — <button type="button" data-k="nf" data-act="day" data-day="9">Nov 9</button> is free.')).toMatch(/^8 nov: c’è una prova — <button[^>]*>9 nov<\/button> è libero\.$/);
  });
});

describe('no sentence carries the translation of another one', () => {
  // 12-26: eight lines pasted one after the other had slipped by five. Every key was there, so nothing else noticed.
  const bare = (s: string) => s.replace(/<[^>]+>/g, '').trim();
  test.each([['it', IT], ['es', ES]] as const)('%s: a question stays a question, a line stays about as long', (_lang, dict) => {
    const off = Object.entries(dict).filter(([en, tr]) => {
      const [a, b] = [bare(en), bare(tr)];
      if (a.endsWith('?')) return !b.endsWith('?');
      return a.length >= 25 && (b.length / a.length < 0.5 || b.length / a.length > 2.1);
    });
    expect(off).toEqual([]);
  });
});

describe('one Spanish word for one thing', () => {
  // 12-26: ordenador and computadora, teléfono and móvil, tablet and tableta were on the same pages. The app says the first of each.
  test('teléfono, ordenador, tablet, in every dictionary', () => {
    for (const f of ['es', 'guides.es', 'preview.es']) {
      const d = JSON.parse(readFileSync(path.join(SITE_ROOT, `src/i18n/dict/${f}.json`), 'utf8')) as Record<string, string>;
      const bad = Object.values(d).filter((v) => /\b(m[óo]vil(es)?|celular(es)?|computador[ae]?s?|tabletas?)\b/i.test(v));
      expect(bad, f).toEqual([]);
    }
  });
});
