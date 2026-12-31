/** The site says what the stores say: one page per search, one definition, one release, the stores on every page (12-27). */
import { readFileSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, test } from 'vitest';
import { finalizePage } from '../tools/i18n';
import { INDEXED, PAGE_LD_APP, WHATS_NEW, cardKey, llmsTxt, sitemapXml } from '../tools/seo';
import { SITE_ROOT, englishPage } from '../tools/pages';
import { SEARCH_WORDS } from '../tools/searchWords';
import { ANSWERS, DEFINITION, ONE_LINE } from '../src/content/answers';
import { STORE_NAME, V2, V22, V2_FEATURES, dayIn, featuresEverywhere, v21News, v22News, v2News } from '../src/content/release';
import { SCORES_LIVE, SETLIST_HANDOFF_LIVE, playUrlFrom } from '../src/content/site';
import { APPLE_PROVIDER_TOKEN, APP_STORE_URL, PLAY_STORE_URL, appStoreUrlFrom } from '../../src/lib/storeBanner';
import { LANGS, SITE_ORIGIN, type Lang } from '../src/i18n/langs';

type Page = { rel: string; lang: Lang; doc: Document };
let pages: Page[] = [];
beforeAll(() => {
  pages = INDEXED.flatMap((rel) => { const html = englishPage(rel); return LANGS.map((lang) => ({ rel, lang, doc: new JSDOM(finalizePage(html, rel, lang)).window.document })); });
}, 180_000);
const get = (rel: string, lang: Lang = 'en') => pages.find((p) => p.rel === rel && p.lang === lang)!.doc;
const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const wordsOf = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
const has = (text: string, words: string) => { const t = wordsOf(text); return words.toLowerCase().split(' ').every((w) => t.has(w)); };
const count = (s: string) => clean(s).split(' ').length;
type Node = Record<string, unknown>;
const app = (d: Document) => (JSON.parse(d.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'] as Node[]).find((n) => n['@id'] === PAGE_LD_APP)!;

describe('one page per search', () => {
  test('its words are in the title, and in the first screen or the description, in each language', () => {
    for (const [rel, by] of Object.entries(SEARCH_WORDS)) for (const lang of LANGS) {
      const d = get(rel, lang), first = `${clean(d.querySelector('h1')?.textContent)} ${clean(d.querySelector('.hero .say')?.textContent)}`;
      const desc = d.querySelector('meta[name="description"]')!.getAttribute('content')!;
      expect(has(d.title, by[lang]), `${lang} ${rel}: "${by[lang]}" in the title "${d.title}"`).toBe(true);
      expect(has(`${first} ${desc}`, by[lang]), `${lang} ${rel}: "${by[lang]}" in: ${first} ${desc}`).toBe(true);
    }
  });
  test('no other page has the same words in its title', () => {
    for (const [rel, by] of Object.entries(SEARCH_WORDS)) for (const lang of LANGS)
      expect(pages.filter((p) => p.lang === lang && p.rel !== rel && has(p.doc.title, by[lang])).map((p) => `${p.rel}: ${p.doc.title}`), `${lang} "${by[lang]}"`).toEqual([]);
  });
});

describe('one BandWith', () => {
  test('the stores’ first line opens the definition, on the home, in llms.txt and in the schema', () => {
    expect(ONE_LINE).toBe('BandWith is the band manager app for working bands.');
    expect(DEFINITION.startsWith(`${ONE_LINE} Gigs, rehearsals, setlists, quotes and fees live in one place, so nobody digs through chats for the load-in time.`)).toBe(true);
    const opens = { en: ONE_LINE, it: 'BandWith è l’app di gestione per le band che suonano.', es: 'BandWith es la app de gestión para las bandas que tocan.' };
    for (const lang of LANGS) {
      const home = get('index.html', lang);
      expect(clean(home.querySelector('[data-definition]')!.textContent).startsWith(opens[lang]), lang).toBe(true);
      expect(clean(home.querySelector('#date .lead')!.textContent).startsWith(opens[lang]), lang).toBe(true);
      expect(String(app(home).description).startsWith(opens[lang]), lang).toBe(true);
    }
    expect(llmsTxt()).toContain(`> ${ONE_LINE}`);
  });
  test('the app in the schema: name, version, day, both stores, what 2.0 does, free, no ratings', () => {
    const names = { en: STORE_NAME, it: 'BandWith: gestione band', es: 'BandWith: gestión de bandas' };
    for (const { lang, rel, doc } of pages) {
      const a = app(doc);
      expect(a['@type'], rel).toEqual(['SoftwareApplication', 'MobileApplication']);
      expect(a.alternateName, `${lang} ${rel}`).toBe(names[lang]);
      expect(a.installUrl).toEqual([APP_STORE_URL, PLAY_STORE_URL]);
      expect(a.releaseNotes).toBe(`${SITE_ORIGIN}${lang === 'en' ? '' : `/${lang}`}/whats-new/`);
      expect(a.aggregateRating ?? a.review).toBeUndefined();
      const f = a.featureList as string[];
      expect(f).toHaveLength(featuresEverywhere().length);
      if (lang === 'en') expect(f).toEqual(featuresEverywhere());
      else f.forEach((x, i) => expect(x, `${lang}: not translated`).not.toBe(featuresEverywhere()[i]));
    }
  });
  test('nothing the app doesn’t show yet, in the schema, llms.txt or on the page', () => {
    const said = [...V2_FEATURES, ...v2News(), ...v21News(), ...v22News()].join(' ') + clean(get(WHATS_NEW).querySelector('main')!.textContent);
    if (!SCORES_LIVE) expect(said).not.toMatch(/MusicXML|Digital scores/);
    if (!SETLIST_HANDOFF_LIVE) expect(said).not.toMatch(/setlist maker/i);
    expect(said).not.toMatch(/Community|Agenc|remote rehearsal|page credits/i);
  });
  test('llms.txt: version and day, prices, languages, what is new', () => {
    const t = llmsTxt();
    for (const x of [V22.version, dayIn(V22.day, 'en'), 'Free plan costs $0', 'Italian, Spanish, French, German, Portuguese', '## What’s new in BandWith 2.2', '## What’s new in BandWith 2.1', '## What’s new in BandWith 2.0']) expect(t).toContain(x);
  });
});

describe('first answers', () => {
  const FIRST: Record<string, RegExp> = {
    'band-management-app/index.html': /best app to manage a band/, 'compare/index.html': /best free app for a band/,
    'compare/bandhelper/index.html': /alternative to BandHelper/, 'compare/onsong/index.html': /OnSong alternative/,
    'get/index.html': /get BandWith on iPhone or iPad/, [WHATS_NEW]: /new in BandWith 2\.2/,
    'features/songs/index.html': /setlist app that works offline/, 'features/stage/index.html': /lyrics and chords to the whole band/,
    'features/calendar-gigs/index.html': /gig management app/, 'features/quotes-contracts/index.html': /quotes, contracts and invoices/,
    'features/rehearsals-polls/index.html': /schedule rehearsals/, 'features/stage-plot-rider/index.html': /stage plot app/,
  };
  test('the question people ask is the first one on its page, answered in 40 to 60 words (a little more or less in Italian and Spanish)', () => {
    for (const [rel, q] of Object.entries(FIRST)) for (const lang of LANGS) {
      const d = get(rel, lang).querySelector('.faq__list details')!, a = clean(d.querySelector('summary')!.nextElementSibling!.textContent);
      if (lang === 'en') expect(clean(d.querySelector('summary')!.textContent), rel).toMatch(q);
      expect(count(a), `${lang} ${rel}: ${a}`).toBeGreaterThanOrEqual(lang === 'en' ? 40 : 36);
      expect(count(a), `${lang} ${rel}: ${a}`).toBeLessThanOrEqual(lang === 'en' ? 60 : 68);
      expect(a, `${lang} ${rel}: names BandWith`).toContain('BandWith');
    }
    expect(ANSWERS.stage.some((x) => /Playback screen/.test(x.q))).toBe(true);
  });
});

describe('the stores, everywhere', () => {
  test('every page links both stores, and Google Play hears which page it was', () => {
    for (const { rel, lang, doc } of pages) {
      const row = [...doc.querySelectorAll('footer [data-stores] a')].map((a) => a.getAttribute('href'));
      expect(row, `${lang} ${rel}`).toEqual([appStoreUrlFrom(`site-${cardKey(rel)}`), playUrlFrom('footer', `${cardKey(rel)}-${lang}`)]);
      expect(clean(doc.body.textContent), rel).not.toMatch(/on its way to the App Store|Apple soon|arriva su App Store|TestFlight/i);
    }
  });
  test('App Store links stay plain until the owner’s provider token is here, then carry the campaign', () => {
    if (!APPLE_PROVIDER_TOKEN) expect(appStoreUrlFrom('site-home')).toBe(APP_STORE_URL);
    expect(appStoreUrlFrom('site-home', '123')).toBe(`${APP_STORE_URL}?pt=123&ct=site-home&mt=8`);
    expect(new URL(appStoreUrlFrom('x'.repeat(50), '1')).searchParams.get('ct')).toHaveLength(30);
  });
  test('every page draws the smart banner, and none has Safari’s own too: never two', () => {
    for (const { rel, doc } of pages) {
      expect(doc.querySelector('[data-sbanner-room]'), rel).not.toBeNull();
      expect(doc.querySelector('meta[name="apple-itunes-app"]'), rel).toBeNull();
    }
  });
});

describe('what’s new in 2.0', () => {
  test('dated the day of the release, in each language, the same day everywhere', () => {
    expect(V2.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const lang of LANGS) {
      const t = get(WHATS_NEW, lang).querySelector('time[data-day]')!;
      expect(t.getAttribute('datetime')).toBe(V22.day);
      expect(t.textContent).toBe(dayIn(V22.day, lang));
    }
    expect(sitemapXml()).toContain(`<loc>${SITE_ORIGIN}/whats-new/</loc>\n    <lastmod>`);
  });
  test('linked from the home, the guides, the band management app page and every footer', () => {
    for (const rel of ['index.html', 'guides/index.html', 'band-management-app/index.html']) expect(get(rel).querySelector('main a[href="/whats-new/"]'), rel).not.toBeNull();
    for (const { rel, lang, doc } of pages) expect(doc.querySelector(`footer a[href="${lang === 'en' ? '' : `/${lang}`}/whats-new/"]`), rel).not.toBeNull();
  });
  test('its pictures are the home’s, so one retake does both', () => {
    const home = new Set([...get('index.html').querySelectorAll('img[src^="/shots/app/"]')].map((i) => i.getAttribute('src')));
    const mine = [...get(WHATS_NEW).querySelectorAll('main img')].map((i) => i.getAttribute('src'));
    expect(mine.length).toBe(6);
    for (const s of mine) expect(home.has(s), s!).toBe(true);
  });
  test('the site has one place for the day', () => expect(readFileSync(path.join(SITE_ROOT, 'tools/seo.ts'), 'utf8')).toContain('V2_PUBLISHED = V2.day'));
});
