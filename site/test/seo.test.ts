/**
 * Search engines and AI assistants (SEO, GEO, AEO):
 * - robots.txt, sitemap.xml (every page in every language, hreflang alternates), llms.txt;
 * - every built page: canonical, reciprocal hreflang, absolute og:image, Twitter card;
 * - Schema.org JSON-LD that parses and matches the visible page (FAQ = the Q&A on the page);
 * - quotable answers: the "What is BandWith?" definition and the Q&A blocks;
 * - the 404 page stays out of the index; the hosting config redirects duplicate URLs.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { existsSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import { PAGES, SITE_ROOT, englishPage } from '../tools/pages';
import { finalizePage, pagePath } from '../tools/i18n';
import { LANGS, SITE_ORIGIN, pathIn, type Lang } from '../src/i18n/langs';
import { FILM_PAGE, HUBS, ROUND_PUBLISHED, V2_PUBLISHED, pageDate, pageSources, INDEXED, NOT_FOUND, FAQ_SCHEMA, OFFER_AVAILABILITY, SAME_AS, APP_SAME_AS, PLANS_START, GUIDES_PUBLISHED, PUBLISHED, SITEMAPS, robotsTxt, seoFiles, sitemapXml, llmsTxt, llmsFullTxt, hostingConfig, AI_CRAWLERS } from '../tools/seo';
import { ANSWERS, DEFINITION, HOME_ANSWERS } from '../src/content/answers';
import { FIGURES, PLAN_ANSWERS } from '../src/content/pricing';
import { CHANNELS } from '../src/content/features';
import { academyArticle, ACADEMY_GUIDE, APP_URL, PLAY_URL } from '../src/content/site';
import { BY_ID } from '../../academy/content';
import { SAME } from '../src/i18n/same';
import { cardWords } from '../tools/card-words.mjs';
import { IOS_LIVE, operatingSystems } from '../src/content/store';
import { APP_STORE_URL, STORE_SWITCHES_GUESS } from '../../src/lib/storeBanner';

const SITE = path.resolve(__dirname, '..');
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

type Built = { rel: string; lang: Lang; url: string; doc: Document };
const BUILT: Built[] = INDEXED.flatMap((rel) =>
  LANGS.map((lang) => ({
    rel, lang, url: SITE_ORIGIN + pathIn(pagePath(rel), lang),
    doc: new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document,
  })),
);
const byUrl = new Map(BUILT.map((b) => [b.url, b]));

type Node = Record<string, unknown> & { '@type'?: string | string[] };
function graph(doc: Document): Node[] {
  const out: Node[] = [];
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    const data = JSON.parse(s.textContent ?? '');
    out.push(...((data['@graph'] as Node[] | undefined) ?? [data]));
  }
  return out;
}
const ofType = (g: Node[], t: string) => g.filter((n) => ([] as unknown[]).concat(n['@type']).includes(t));

describe('robots.txt', () => {
  const txt = robotsTxt();
  test('names both addresses of the sitemap, each once', () => {
    expect(txt.match(/^Sitemap: .*$/gm)).toEqual([`Sitemap: ${SITE_ORIGIN}/sitemap.xml`, `Sitemap: ${SITE_ORIGIN}/sitemap-pages.xml`]);
  });
  test('lets every crawler read the site and points to the sitemap', () => {
    expect(txt).toMatch(/^User-agent: \*$/m);
    expect(txt).toMatch(/^Allow: \/$/m);
    expect(txt).not.toMatch(/^Disallow: \/\s*$/m);
    expect(txt).toMatch(/^Disallow: \/api\/$/m);
    expect(txt).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });
  test('names the AI crawlers, and lets them in', () => {
    for (const bot of ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'Bingbot']) {
      expect(AI_CRAWLERS).toContain(bot);
      expect(txt).toContain(`User-agent: ${bot}`);
    }
  });
});

describe('sitemap.xml', () => {
  const xml = sitemapXml(() => '2026-11-21');
  const doc = new JSDOM(xml, { contentType: 'text/xml' }).window.document;
  const urls = [...doc.getElementsByTagName('url')];
  const loc = (u: Element) => u.getElementsByTagName('loc')[0]?.textContent ?? '';

  test('lists every page in every language, once', () => {
    const want = INDEXED.flatMap((rel) => LANGS.map((l) => SITE_ORIGIN + pathIn(pagePath(rel), l))).sort();
    expect(urls.map(loc).sort()).toEqual(want);
    expect(want.length).toBe(Object.keys(PAGES).length * LANGS.length);
  });

  test('the build writes the same list at both addresses', () => {
    const files = seoFiles([]);
    const locs = (f: string) => [...(files[f] ?? '').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(SITEMAPS).toEqual(['sitemap.xml', 'sitemap-pages.xml']);
    expect(locs('sitemap-pages.xml')).toEqual(urls.map(loc));
    expect(files['sitemap-pages.xml']).toBe(files['sitemap.xml']);
  });

  test('every URL has its hreflang alternates, x-default and a lastmod', () => {
    for (const u of urls) {
      const alts = [...u.getElementsByTagName('xhtml:link')].map((l) => `${l.getAttribute('hreflang')} ${l.getAttribute('href')}`);
      const built = byUrl.get(loc(u))!;
      const head = [...built.doc.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => `${l.getAttribute('hreflang')} ${l.getAttribute('href')}`);
      expect(alts.sort(), loc(u)).toEqual(head.sort());
      expect(u.getElementsByTagName('lastmod')[0]?.textContent).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });

  test('a page carries the day it last changed: its own sources, never the menu; not before it went online; the schema says the same day', () => {
    const real = new JSDOM(sitemapXml(), { contentType: 'text/xml' }).window.document;
    for (const rel of INDEXED) {
      const src = pageSources(rel);
      expect(src.length, rel).toBeGreaterThan(rel === 'get/index.html' ? 0 : 1);
      for (const f of src) expect(existsSync(path.join(SITE_ROOT, f)), f).toBe(true);
      expect(src.join()).not.toMatch(/partials|i18n/);
      const day = pageDate(rel), shown = [...real.getElementsByTagName('url')].filter((u) => LANGS.some((l) => loc(u) === `${SITE_ORIGIN}${pathIn(pagePath(rel), l)}`)).map((u) => u.getElementsByTagName('lastmod')[0].textContent);
      expect(shown, rel).toEqual([day, day, day]);
      expect(day >= (PUBLISHED[rel] ?? ''), rel).toBe(true);
      // Written after the last time the site went online: it comes out with 2.0, and says so.
      expect(day > ROUND_PUBLISHED && day < V2_PUBLISHED, `${rel} ${day}`).toBe(false);
      for (const b of BUILT.filter((x) => x.rel === rel)) for (const a of ofType(graph(b.doc), 'Article')) expect(a.dateModified, b.url).toBe(day);
    }
  });

  test('leaves the 404 page out', () => {
    expect(xml).not.toContain('404');
    expect(INDEXED).not.toContain(NOT_FOUND);
  });
});

describe('titles and descriptions for search results', () => {
  const indexed = BUILT.filter((b) => !b.doc.querySelector('meta[name="robots"][content*="noindex"]'));
  const title = (b: (typeof BUILT)[number]) => b.doc.title.trim();
  const desc = (b: (typeof BUILT)[number]) => b.doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';

  test('every page says what it is, with the brand, short enough to show whole', () => {
    for (const b of indexed) {
      expect(title(b), b.url).toContain('BandWith');
      // Google cuts titles at about 60 characters; the home's (the owner's wording) may run a few over.
      expect(title(b).length, `${b.url}: ${title(b)}`).toBeLessThanOrEqual(64);
      // Not the old "Name · BandWith": the words people search for, then the brand.
      expect(title(b), b.url).not.toMatch(/ · BandWith$/);
    }
  });

  test('no two pages share a title or a description, in any language', () => {
    for (const pick of [title, desc]) {
      const seen = new Map<string, string>();
      for (const b of indexed) {
        const v = pick(b);
        expect(seen.get(v), `${b.url} repeats ${seen.get(v)}: ${v}`).toBeUndefined();
        seen.set(v, b.url);
      }
    }
  });

  test('the home: "Band with a plan" as its headline, "Run the band. Play the show." as its share title, neither as its <title>', () => {
    const home = indexed.find((b) => b.url === `${SITE_ORIGIN}/`)!;
    expect(title(home)).toBe('BandWith – Band Manager App for Gigs, Rehearsals & Setlists');
    expect(home.doc.querySelector('h1')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Band with a plan');
    expect(home.doc.querySelector('meta[property="og:title"]')!.getAttribute('content')).toBe('BandWith · Run the band. Play the show.');
    const it = indexed.find((b) => b.url === `${SITE_ORIGIN}/it/`)!;
    const es = indexed.find((b) => b.url === `${SITE_ORIGIN}/es/`)!;
    expect(title(it)).toBe('BandWith – Gestione band: concerti, prove e scalette');
    expect(title(es)).toBe('BandWith – Gestión de bandas: conciertos, ensayos y setlists');
  });

  test('Rehearsals: titled and headed for people looking for a rehearsal schedule', () => {
    const page = (path: string) => indexed.find((b) => b.url === `${SITE_ORIGIN}${path}`)!;
    expect(title(page('/features/rehearsals-polls/'))).toBe('Band Rehearsal Scheduling App | BandWith');
    const h1 = (path: string) => [...page(path).doc.querySelectorAll('h1 .l')].map((l) => l.textContent!.trim()).join(' ');
    expect(h1('/features/rehearsals-polls/')).toBe('Find the right day for band rehearsal.');
    expect(h1('/it/features/rehearsals-polls/')).toBe('Trova il giorno giusto per le prove della band.');
    expect(h1('/es/features/rehearsals-polls/')).toBe('Encuentra el día perfecto para ensayar con la banda.');
  });
});

const CARD_WORDS: Record<string, string> = JSON.parse(readFileSync(path.join(SITE, 'tools/og-cards.json'), 'utf8'));

describe('every built page', () => {
  for (const b of BUILT) {
    describe(`${b.lang} ${pagePath(b.rel)}`, () => {
      test('canonical is itself, hreflang alternates point back', () => {
        expect(b.doc.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
        expect(b.doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(b.url);
        const alts = [...b.doc.querySelectorAll('link[rel="alternate"][hreflang]')];
        expect(alts.map((a) => a.getAttribute('hreflang'))).toEqual([...LANGS, 'x-default']);
        for (const a of alts) {
          const other = byUrl.get(a.getAttribute('href')!);
          expect(other, a.getAttribute('href')!).toBeDefined();
          const back = [...other!.doc.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.getAttribute('href'));
          expect(back).toContain(b.url);
        }
      });

      test('a share card: absolute og:image that exists, Twitter large card', () => {
        const img = b.doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '';
        expect(img.startsWith(`${SITE_ORIGIN}/og/`), img).toBe(true);
        expect(existsSync(path.join(SITE, 'public', img.slice(SITE_ORIGIN.length))), img).toBe(true);
        // The card says what the page says today (12-27: the feature pages' cards still read "The app" beside the arrow).
        // Red? pnpm build:site && node site/tools/og-cards.mjs <page>
        if (!/^g\//.test(b.rel)) expect(CARD_WORDS[path.basename(img).replace(/\.jpg.*$/, '')], img).toBe(cardWords(b.doc));
        expect(b.doc.querySelectorAll('meta[property="og:image"]')).toHaveLength(1);
        expect(b.doc.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe('1200');
        expect(b.doc.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe('630');
        expect(b.doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');
        expect(b.doc.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe(b.doc.querySelector('meta[property="og:title"]')?.getAttribute('content'));
        expect(b.doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content')).toBe('BandWith');
        const desc = b.doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
        expect(desc.length, desc).toBeGreaterThan(70);
        // Google shows about 155–160 characters: every page says its piece inside that, in every language.
        expect(desc.length, desc).toBeLessThanOrEqual(160);
      });

      test('JSON-LD parses and describes this page', () => {
        const g = graph(b.doc);
        expect(ofType(g, 'Organization')).toHaveLength(1);
        expect(ofType(g, 'Organization')[0].email).toBe('ciao@bandwith.fun');
        expect(ofType(g, 'Organization')[0]['@id']).toBe(`${SITE_ORIGIN}/#organization`);
        expect(ofType(g, 'WebSite')[0]['@id']).toBe(`${SITE_ORIGIN}/#website`);
        expect(ofType(g, 'WebSite')).toHaveLength(1);
        const [page] = ofType(g, 'WebPage').concat(ofType(g, 'FAQPage'), ofType(g, 'CollectionPage'));
        expect(page, 'a WebPage').toBeDefined();
        expect(page.url).toBe(b.url);
        expect(page.inLanguage).toBe(b.lang);
        expect(page.name).toBe(b.doc.title);
        const ids = new Set(g.map((n) => n['@id']));
        expect(ids.size).toBe(g.length);
        // Every reference inside the graph points to a node in it.
        const refs = JSON.stringify(g).match(/"@id":"[^"]+"(?=})/g) ?? [];
        for (const r of refs) expect(ids.has(r.slice(7, -1)), r).toBe(true);
      });

      test('FAQPage markup: on /faq/ and /get/ it is the Q&A the page shows, elsewhere there is none', () => {
        const shown = [...b.doc.querySelectorAll('.faq__list details')].map((d) => ({
          q: d.querySelector('summary')!.textContent!.replace(/\s+/g, ' ').trim(),
          a: d.querySelector('summary')!.nextElementSibling!.textContent!.replace(/\s+/g, ' ').trim(),
        }));
        const faq = ofType(graph(b.doc), 'FAQPage')[0] as { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] } | undefined;
        if (!FAQ_SCHEMA.includes(b.rel)) { expect(faq).toBeUndefined(); return; }
        expect(shown.length).toBeGreaterThan(0);
        expect(faq?.mainEntity?.map((q) => ({ q: q.name, a: q.acceptedAnswer.text }))).toEqual(shown);
      });

      test('Guide links are the Academy’s static pages in this language, to articles that exist', () => {
        const hrefs = [...b.doc.querySelectorAll('a[href*="app.bandwith.fun/academy"]')].map((a) => a.getAttribute('href')!);
        expect(hrefs.length).toBeGreaterThanOrEqual(1); // the footer's (12-26: off the menu)
        const re = new RegExp(`^https://app\\.bandwith\\.fun/academy/${b.lang}/(?:a/([a-z0-9-]+)/)?$`);
        for (const h of hrefs) {
          const m = re.exec(h);
          expect(m, `${b.url} → ${h}`).not.toBeNull();
          if (m?.[1]) expect(BY_ID.has(m[1]), h).toBe(true);
        }
      });
    });
  }

  test('the app (SoftwareApplication) on the home, Get and Devices pages: the platforms it is on today, free, no ratings', () => {
    for (const b of BUILT.filter((x) => ['index.html', 'get/index.html', 'features/devices/index.html'].includes(x.rel))) {
      const [app] = ofType(graph(b.doc), 'SoftwareApplication') as Node[];
      expect(app, `${b.lang} ${b.rel}`).toBeDefined();
      // The Apple systems only while the App Store has the app: the ios store switch decides (site/test/site-truth.test.ts).
      expect(app.operatingSystem).toBe(operatingSystems(STORE_SWITCHES_GUESS.ios));
      for (const os of ['Android', 'Web']) expect(String(app.operatingSystem)).toContain(os);
      const offers = app.offers as { price: string; priceCurrency: string };
      expect(offers.price).toBe('0');
      expect(app.aggregateRating).toBeUndefined();
      expect(app.review).toBeUndefined();
    }
  });

  test('every question carries FAQPage markup on one URL only, and /faq/ has all of the site’s answers', () => {
    for (const lang of LANGS) {
      const seen = new Map<string, string>();
      for (const b of BUILT.filter((x) => x.lang === lang)) {
        const faq = ofType(graph(b.doc), 'FAQPage')[0] as { mainEntity?: { name: string }[] } | undefined;
        for (const q of faq?.mainEntity ?? []) {
          expect(seen.get(q.name), `${q.name}: ${seen.get(q.name)} and ${b.url}`).toBeUndefined();
          seen.set(q.name, b.url);
        }
      }
      const all = [...HOME_ANSWERS, ...PLAN_ANSWERS, ...Object.values(ANSWERS).flat()].length;
      expect([...seen.values()].filter((u) => u.endsWith('/faq/')).length, lang).toBe(all);
      expect([...seen.values()].filter((u) => u.endsWith('/get/')).length, lang).toBeGreaterThanOrEqual(5);
    }
    const faq = ofType(graph(byUrl.get(`${SITE_ORIGIN}/faq/`)!.doc), 'FAQPage')[0] as { mainEntity: { name: string }[] };
    expect(faq.mainEntity.map((q) => q.name).sort()).toEqual([...HOME_ANSWERS, ...PLAN_ANSWERS, ...Object.values(ANSWERS).flat()].map((x) => x.q).sort());
  });

  test('the offer: free and in stock (official, no capped spots since 12-11); the profiles are BandWith’s own', () => {
    expect(OFFER_AVAILABILITY).toBe('https://schema.org/InStock');
    for (const b of BUILT.filter((x) => x.rel === 'index.html')) {
      const [app] = ofType(graph(b.doc), 'SoftwareApplication') as Node[];
      expect((app.offers as { availability: string }).availability).toBe(OFFER_AVAILABILITY);
      // Only BandWith's own public pages: never a founder's personal channel.
      expect(SAME_AS.map((u) => new URL(u).hostname.replace('www.', ''))).toEqual(['instagram.com', 'facebook.com', 'x.com', 'tiktok.com']);
      for (const u of SAME_AS) expect(u.toLowerCase(), u).toContain('bandwith');
      expect(ofType(graph(b.doc), 'Organization')[0].sameAs).toEqual(SAME_AS);
      expect(APP_SAME_AS).toEqual([APP_STORE_URL, PLAY_URL]);
      expect(app.downloadUrl).toEqual([APP_STORE_URL, PLAY_URL, APP_URL]);
      expect(app.sameAs).toEqual(APP_SAME_AS);
    }
  });

  test('the pricing page marks up Free, Pro and Bandleader with the amounts it shows, paid ones from the day they start', () => {
    for (const b of BUILT.filter((x) => x.rel === 'pricing/index.html')) {
      const [app] = ofType(graph(b.doc), 'SoftwareApplication') as Node[];
      const offers = app.offers as { name: string; price: string; priceCurrency: string; availability?: string; availabilityStarts?: string; priceSpecification?: { billingDuration: string; price: string; priceCurrency: string } }[];
      expect(offers.map((o) => [o.name, '$' + o.price, o.priceSpecification?.billingDuration]), b.url).toEqual([
        ['Free', '$0', undefined],
        ['Pro', FIGURES.pro.month, 'P1M'], ['Pro', FIGURES.pro.year, 'P1Y'],
        ['Bandleader', FIGURES.bandleader.month, 'P1M'], ['Bandleader', FIGURES.bandleader.year, 'P1Y'],
      ]);
      // Nobody can buy before the plans start: no "in stock" on them, a start date instead.
      for (const o of offers.slice(1)) { expect([o.priceSpecification!.price, o.priceSpecification!.priceCurrency, o.priceCurrency]).toEqual([o.price, 'USD', 'USD']); expect(o.availability).toBeUndefined(); expect(o.availabilityStarts).toBe(PLANS_START); }
      expect(PLANS_START).toBe('2027-01-01');
      if (b.lang === 'en') expect(b.doc.body.textContent).toMatch(/from January/);
    }
  });

  test('the pages that answer a search say who wrote them and when; the comparison lists the apps of its table', () => {
    const guides = BUILT.filter((x) => !HUBS.includes(x.rel) && /^(band-management-app|compare|guides|stage-plot-maker|setlist-maker|templates|sheet-music-app|whats-new)\//.test(x.rel));
    expect(guides).toHaveLength(16 * LANGS.length);
    for (const b of guides) {
      const g = graph(b.doc);
      const [art] = ofType(g, 'Article') as Node[];
      expect(art, b.url).toBeDefined();
      expect(art.headline).toBe(b.doc.querySelector('h1')!.textContent!.replace(/\s+/g, ' ').trim());
      expect(art.author).toEqual({ '@id': `${SITE_ORIGIN}/#organization` });
      expect(art.mainEntityOfPage).toEqual({ '@id': `${b.url}#webpage` });
      expect(ofType(g, 'WebPage')[0].mainEntity).toEqual({ '@id': art['@id'] });
      expect(art.datePublished).toBe(PUBLISHED[b.rel] ?? GUIDES_PUBLISHED);
      expect(String(art.dateModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(String(art.dateModified) >= String(art.datePublished), `${b.url}: ${art.dateModified}`).toBe(true);
      const lists = ofType(g, 'ItemList') as (Node & { itemListElement: { name: string; url: string }[] })[];
      if (b.rel !== 'compare/index.html') { expect(lists).toHaveLength(0); continue; }
      const names = [...b.doc.querySelectorAll('#table tbody tr th')].map((th) => th.querySelector('a')!.textContent!.trim());
      expect(names).toHaveLength(10);
      expect(art.mainEntity).toEqual({ '@id': lists[0]['@id'] });
      expect(lists[0].itemListElement.map((x) => x.name)).toEqual(names);
      for (const x of lists[0].itemListElement) expect(x.url).toMatch(/^https:\/\//);
    }
    for (const b of BUILT.filter((x) => !guides.includes(x))) expect(ofType(graph(b.doc), 'Article'), b.url).toHaveLength(0);
  });

  test('Free tools and Guides: a list of the pages they lead to, in their order, each a page of the site in that language', () => {
    const hubs = BUILT.filter((x) => HUBS.includes(x.rel));
    expect(hubs).toHaveLength(2 * LANGS.length);
    for (const b of hubs) {
      const g = graph(b.doc), [list] = ofType(g, 'ItemList') as (Node & { itemListElement: { name: string; url: string }[] })[];
      expect(ofType(g, 'CollectionPage')[0].mainEntity).toEqual({ '@id': list['@id'] });
      const shown = [...b.doc.querySelectorAll('[data-hub] a')];
      expect(list.itemListElement.map((x) => x.name)).toEqual(shown.map((a) => a.querySelector('b')!.textContent));
      for (const x of list.itemListElement) expect(BUILT.map((y) => y.url), x.url).toContain(x.url.replace(/#.*/, ''));
    }
  });

  test('nothing in the schema that the pages no longer show: the film only on its own page, and the app\'s pictures are the ones on the home', () => {
    for (const b of BUILT) {
      if (b.rel !== FILM_PAGE) expect(JSON.stringify(graph(b.doc)), b.url).not.toMatch(/VideoObject|youtu|\.mp4/);
      const home = BUILT.find((x) => x.rel === 'index.html' && x.lang === b.lang)!;
      const shown = [...home.doc.querySelectorAll('img')].map((i) => SITE_ORIGIN + i.getAttribute('src'));
      for (const app of ofType(graph(b.doc), 'SoftwareApplication') as (Node & { screenshot?: string[] })[]) for (const s of app.screenshot ?? []) expect(shown, `${b.url} ${s}`).toContain(s);
    }
  });

  test('the Get page: no waitlist or counter; the Apple door opens the App Store', () => {
    for (const b of BUILT.filter((x) => x.rel === 'get/index.html')) {
      expect(b.doc.querySelector('#waitlist, #why, [data-cap-block], form'), b.url).toBeNull();
      const links = [...b.doc.querySelectorAll('#ios a[href]')].filter((a) => !a.closest('[hidden]')).map((a) => a.getAttribute('href'));
      expect(links, b.url).toEqual(['https://apps.apple.com/app/id6833975020']);
      expect(b.doc.querySelector('#ios [hidden]'), b.url).toBeNull();
      // The doors themselves are always there.
      expect(b.doc.querySelector('[data-doors]')?.closest('[hidden]')).toBeNull();
    }
  });

  test('feature pages: a two-step breadcrumb, Home → the channel, in the page language', () => {
    for (const b of BUILT.filter((x) => x.rel.startsWith('features/'))) {
      const [crumbs] = ofType(graph(b.doc), 'BreadcrumbList') as { itemListElement: { position: number; name: string; item: string }[] }[];
      expect(crumbs, b.url).toBeDefined();
      expect(crumbs.itemListElement.map((i) => i.position)).toEqual([1, 2]);
      expect(crumbs.itemListElement[0].item).toBe(SITE_ORIGIN + pathIn('/', b.lang));
      expect(crumbs.itemListElement[1].item).toBe(b.url);
      const slug = b.rel.split('/')[1];
      const name = CHANNELS.find((c) => c.slug === slug)!.name;
      if (b.lang === 'en') expect(crumbs.itemListElement[1].name).toBe(name);
      // A product name (SAME, e.g. Live) reads the same in every language.
      else if (SAME.includes(name)) expect(crumbs.itemListElement[1].name).toBe(name);
      else expect(crumbs.itemListElement[1].name).not.toBe(name);
    }
  });

  test('plan prices are in the structured data of the pricing page only; payment providers nowhere', () => {
    for (const b of BUILT) {
      const ld = [...b.doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join('');
      expect(ld, b.url).not.toMatch(/Paddle|Stripe|Maestro|€/);
      if (b.rel !== 'pricing/index.html') expect(ld, b.url).not.toMatch(/"price":"(?!0")/);
    }
  });
});

describe('answers people and AI assistants can quote', () => {
  test('the definition: one short paragraph that says what BandWith is', () => {
    expect(DEFINITION.startsWith('BandWith is ')).toBe(true);
    expect(words(DEFINITION)).toBeGreaterThanOrEqual(35);
    expect(words(DEFINITION)).toBeLessThanOrEqual(70);
    const home = byUrl.get(`${SITE_ORIGIN}/`)!.doc;
    expect(home.querySelector('[data-definition]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(DEFINITION);
  });

  test('the home page answers at least five questions, every channel page three or more', () => {
    expect(HOME_ANSWERS.length).toBeGreaterThanOrEqual(5);
    for (const c of CHANNELS) expect(ANSWERS[c.slug]?.length ?? 0, c.slug).toBeGreaterThanOrEqual(3);
    const home = byUrl.get(`${SITE_ORIGIN}/`)!.doc;
    expect(home.querySelectorAll('.faq__list details')).toHaveLength(HOME_ANSWERS.length);
    for (const c of CHANNELS) {
      const page = byUrl.get(`${SITE_ORIGIN}/features/${c.slug}/`)!.doc;
      expect(page.querySelectorAll('.faq__list details'), c.slug).toHaveLength(ANSWERS[c.slug].length);
    }
  });

  test('every answer is a question, then a short self-contained answer', () => {
    const all = [...HOME_ANSWERS, ...Object.values(ANSWERS).flat()];
    const qs = new Set<string>();
    for (const { q, a } of all) {
      expect(q.endsWith('?'), q).toBe(true);
      expect(qs.has(q), `twice: ${q}`).toBe(false);
      qs.add(q);
      expect(words(a), q).toBeGreaterThanOrEqual(15);
      expect(words(a), q).toBeLessThanOrEqual(80);
      expect(a, q).toMatch(/BandWith|[A-Z]/);
    }
  });

  test('the FAQ page gathers every question on the site', () => {
    const faq = byUrl.get(`${SITE_ORIGIN}/faq/`)!.doc;
    const shown = new Set([...faq.querySelectorAll('.faq__list summary')].map((s) => s.textContent!.trim()));
    for (const { q } of [...HOME_ANSWERS, ...Object.values(ANSWERS).flat()]) expect(shown.has(q), q).toBe(true);
    expect(faq.querySelectorAll('h1')).toHaveLength(1);
  });
});

describe('llms.txt', () => {
  const txt = llmsTxt();
  test('names BandWith, says what it is and links every page', () => {
    expect(txt.startsWith('# BandWith\n')).toBe(true);
    expect(txt).toMatch(/^> .{80,}$/m);
    for (const rel of INDEXED) expect(txt, rel).toContain(`(${SITE_ORIGIN}${pagePath(rel)})`);
    expect(txt).toContain(`${SITE_ORIGIN}/llms-full.txt`);
    // The Academy (app.bandwith.fun) has its own llms.txt and prerendered pages.
    expect(txt).toContain('(https://app.bandwith.fun/academy/llms.txt)');
    expect(txt).toContain('(https://app.bandwith.fun/academy/en/)');
    expect(txt).toContain(`${SITE_ORIGIN}/it/`);
    expect(txt).toContain(`${SITE_ORIGIN}/es/`);
  });
  test('says near the top where to get the app: both stores and the web app, in the short file and in the full one', () => {
    for (const t of [txt, llmsFullTxt([])]) {
      const top = t.split('\n').slice(0, 6).join('\n');
      for (const url of [APP_STORE_URL, PLAY_URL]) expect(top).toContain(`(${url})`);
      expect(top).toContain(APP_URL);
    }
  });
  test('what is not in the app yet comes last, under a heading that says so', () => {
    const [before, after] = txt.split("## What's next (not in the app yet)");
    for (const p of ['/community/', '/agencies/']) {
      expect(before).not.toContain(`(${SITE_ORIGIN}${p})`);
      expect(after).toContain(`(${SITE_ORIGIN}${p})`);
    }
    expect(after).not.toContain('## ');
    for (const p of ['/free-tools/', '/guides/', '/app/']) expect(before).toContain(`(${SITE_ORIGIN}${p})`);
  });
  test('the full text holds every page title and every answer', () => {
    const full = llmsFullTxt(INDEXED.map((rel) => ({ rel, html: finalizePage(englishPage(rel), rel, 'en') })));
    // The h1 as a heading (its lines may be joined by a space in the text).
    const squeezed = full.replace(/\s+/g, '');
    for (const b of BUILT.filter((x) => x.lang === 'en')) {
      expect(squeezed, b.rel).toContain(`#${b.doc.querySelector('h1')!.textContent!.replace(/\s+/g, '')}`);
    }
    for (const { q, a, aLive } of [...HOME_ANSWERS, ...Object.values(ANSWERS).flat()]) {
      expect(full, q).toContain(q);
      expect(full, q).toContain((IOS_LIVE && aLive) || a);
    }
    expect(full).toContain(DEFINITION);
    expect(full).not.toMatch(/undefined|\[object Object\]|<[a-z]/);
  }, 60_000); // every page is built here: slow on a busy runner
  test('the full text leaves out what the page hides, and says nothing the app stopped doing', () => {
    const full = llmsFullTxt(INDEXED.map((rel) => ({ rel, html: finalizePage(englishPage(rel), rel, 'en') })));
    expect(full).not.toMatch(/Tonight’s show is full|Sold out tonight|Every open spot is taken|Your spot is kept|kept for band invites are taken too|Your door is still open/);
    expect(full).not.toMatch(/click needs the internet|isn’t sent over Bluetooth|Ask the lineup now|Open the gig once while online/);
    // The Get page itself is still there, with its doors and its questions.
    expect(full).toContain('BandWith is free on iPhone, iPad, Android phones and tablets');
    expect(full).toContain('### How do updates arrive?');
    expect(full).toContain('install BandWith from the App Store, then sign up in the app.');
    expect(full).not.toMatch(/on its way to the App Store|Start in Safari|Apple soon/);
    // What the release added.
    for (const words of ['Moving highlight', 'taps Play', 'next 7 days', 'with My part', 'Possible gig – keep the date free', 'Send crash reports', 'Delete this date']) {
      expect(full, words).toContain(words);
    }
  }, 60_000); // every page is built here: slow on a busy runner
  test('Guide links: the article helper and the home point at static English pages', () => {
    expect(academyArticle('count-in')).toBe('https://app.bandwith.fun/academy/en/a/count-in/');
    expect(ACADEMY_GUIDE).toBe('https://app.bandwith.fun/academy/en/');
    expect(llmsTxt()).not.toContain('/academy/#/');
  });
  test('a numbered step keeps its words whole', () => {
    const rel = 'pricing/index.html';
    expect(llmsFullTxt([{ rel, html: finalizePage(englishPage(rel), rel, 'en') }])).toContain('- **From January 1, 2027**: 3 months of Pro, free, until March 31, 2027.');
  }, 60_000);
  test('no plan prices or payment providers', () => {
    expect(txt + llmsFullTxt([])).not.toMatch(/Paddle|Stripe|Maestro|€\s?\d/);
  });
});

describe('404 and hosting', () => {
  test('the 404 page is noindex and has no canonical', () => {
    const doc = new JSDOM(finalizePage(englishPage(NOT_FOUND), NOT_FOUND, 'en')).window.document;
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    expect(doc.querySelector('link[rel="canonical"]')).toBeNull();
    expect(doc.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(0);
    expect(doc.querySelector('a[href="/"]')).not.toBeNull();
  });

  test('duplicate URLs redirect to the one with the slash; hashed files are cached for good', () => {
    const cfg = hostingConfig();
    const redirects = new Map(cfg.redirects.map((r) => [r.source, r]));
    for (const rel of INDEXED) {
      for (const l of LANGS) {
        const p = pathIn(pagePath(rel), l);
        if (p !== '/') expect(redirects.get(p.slice(0, -1))?.destination, p).toBe(p);
        expect(redirects.get(`${p}index.html`)?.destination, p).toBe(p);
      }
    }
    for (const r of cfg.redirects) expect(r.permanent).toBe(true);
    expect(cfg).not.toHaveProperty('trailingSlash');
    const assets = cfg.headers.find((h) => h.source === '/assets/(.*)');
    expect(assets?.headers).toContainEqual({ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' });
  });

  test('a link to the Get page with the next word of a post stuck to it still opens the Get page', () => {
    // Facebook, December 2026: 12 visits to /get/Ya, /get/It’s and /get/Android, all "Page not found".
    const { redirects } = hostingConfig();
    for (const base of ['/', '/it/', '/es/']) {
      const at = redirects.findIndex((r) => r.source === `${base}get/:rest+`);
      expect(redirects[at]).toEqual({ source: `${base}get/:rest+`, destination: `${base}get/`, permanent: true });
      expect(redirects.findIndex((r) => r.source === `${base}get/index.html`)).toBeLessThan(at);
    }
  });

  test('no other site can show ours inside a page of its own; the browser never guesses a file type', () => {
    const all = hostingConfig().headers.find((h) => h.source === '/(.*)');
    expect(all?.headers).toContainEqual({ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" });
    expect(all?.headers).toContainEqual({ key: 'X-Content-Type-Options', value: 'nosniff' });
    expect(all?.headers).toContainEqual({ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' });
    // The gig page's own, stricter rule comes after the general one: the last match wins.
    const cfg = hostingConfig().headers.map((h) => h.source);
    expect(cfg.indexOf('/g/(.*)')).toBeGreaterThan(cfg.indexOf('/(.*)'));
  });

  test("the hosting's own address goes to bandwith.fun, private previews do not", () => {
    const [first] = hostingConfig().redirects;
    expect(first).toEqual({ source: '/:path(.*)', has: [{ type: 'host', value: 'bandwith-site.vercel.app' }], destination: 'https://bandwith.fun/:path', permanent: true });
  });

  test('the new site keeps every URL the old one had indexed, and the old tools index moves to the app page', () => {
    // bandwith.fun before the redesign (12-11): every one of these stays a page
    const before = ['index.html', 'get/index.html', 'faq/index.html', 'pricing/index.html',
      ...['calendar-gigs', 'quotes-contracts', 'money', 'rehearsals-polls', 'chat', 'songs', 'stage', 'stage-plot-rider', 'people', 'privacy', 'devices'].map((s) => `features/${s}/index.html`)];
    for (const rel of before) expect(INDEXED, rel).toContain(rel);
    expect(INDEXED).toContain('app/index.html');
    const redirects = new Map(hostingConfig().redirects.map((r) => [r.source, r.destination]));
    for (const l of LANGS) {
      const base = pathIn('/', l);
      expect(redirects.get(`${base}features`)).toBe(`${base}app/`);
      expect(redirects.get(`${base}features/`)).toBe(`${base}app/`);
    }
  });
});

describe('IndexNow', () => {
  test('the key file is served from the site root and matches scripts/indexnow.sh', () => {
    const keys = readdirSync(path.join(SITE, 'public')).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
    expect(keys).toHaveLength(1);
    const key = keys[0].slice(0, -4);
    expect(readFileSync(path.join(SITE, 'public', keys[0]), 'utf8').trim()).toBe(key);
    expect(readFileSync(path.join(SITE, '../scripts/indexnow.sh'), 'utf8')).toContain(`KEY="${key}"`);
  });

  test('the Academy host serves the same key and the script sends its sitemap too', () => {
    // IndexNow only accepts URLs whose host serves the key: the Academy lives on
    // app.bandwith.fun, so the app's public/ carries the same file.
    const key = readdirSync(path.join(SITE, 'public')).find((f) => /^[0-9a-f]{32}\.txt$/.test(f))!;
    const appKey = path.join(SITE, '../public', key);
    expect(existsSync(appKey)).toBe(true);
    expect(readFileSync(appKey, 'utf8').trim()).toBe(key.slice(0, -4));
    const script = readFileSync(path.join(SITE, '../scripts/indexnow.sh'), 'utf8');
    expect(script).toContain('app.bandwith.fun /academy/sitemap.xml');
    expect(script).toContain('bandwith.fun /sitemap.xml');
  });
});
