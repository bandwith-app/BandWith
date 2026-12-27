/**
 * /community/ and /agencies/: two pages about things that are NOT built yet.
 * The owner's rule (12-11, "A, con le etichette ben visibili"): every section and every mockup screen carries
 * a label a visitor can read, "Opens next" on Community and "Design preview" on Agencies, in the page's
 * language. Nothing on them may read as live: no sign-up door of their own, no form that sends anything.
 *
 * Also here: both pages exist in English, Italian and Spanish, are in the sitemap and llms.txt, have a share
 * card, the footer leads to them (12-26: no longer the menu or the home), and what their scripts write has words in both dictionaries.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage, pagePath } from '../tools/i18n';
import { LANGS, SITE_ORIGIN, pathIn, type Lang } from '../src/i18n/langs';
import { cardPath, sitemapXml, llmsTxt } from '../tools/seo';
import { NEXT } from '../src/content/community';
import { PREVIEW } from '../src/content/agencies';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';

const SITE = path.resolve(__dirname, '..');
const DICT: Record<Exclude<Lang, 'en'>, Record<string, string>> = { it: IT, es: ES };
const said = (en: string, lang: Lang) => (lang === 'en' ? en : DICT[lang][en]);

const PREVIEWS = [
  { key: 'community', rel: 'community/index.html', label: NEXT, shots: 'community', sections: 8, not: /not open yet/i },
  { key: 'agencies', rel: 'agencies/index.html', label: PREVIEW, shots: 'agencies', sections: 12, not: /not in the app yet/i },
] as const;

const built = (rel: string, lang: Lang) => new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('the labels have words in every language', () => {
  test('"Opens next" and "Design preview" are translated, and differ from each other', () => {
    for (const lang of ['it', 'es'] as const) {
      expect(DICT[lang][NEXT], `${lang}: ${NEXT}`).toBeTruthy();
      expect(DICT[lang][PREVIEW], `${lang}: ${PREVIEW}`).toBeTruthy();
      expect(DICT[lang][NEXT]).not.toBe(DICT[lang][PREVIEW]);
    }
  });
});

for (const p of PREVIEWS) {
  describe(`/${p.key}/`, () => {
    test('is a page of the site', () => {
      expect(PAGES[p.key]).toBe(p.rel);
    });

    for (const lang of LANGS) {
      const doc = built(p.rel, lang);
      const label = said(p.label, lang);
      const main = doc.querySelector('#main')!;

      describe(lang, () => {
        test('renders: language, one h1, its sections, the menu and the footer', () => {
          expect(doc.documentElement.lang).toBe(lang);
          expect(main.querySelectorAll('h1')).toHaveLength(1);
          expect(main.querySelectorAll(':scope > section')).toHaveLength(p.sections);
          expect(doc.querySelector('.nav')).toBeTruthy();
          expect(doc.querySelector('footer')).toBeTruthy();
          expect(doc.body.dataset.page).toBe(p.key);
        });

        test('the title, the description and the hero say it is not there yet', () => {
          expect(doc.title.toLowerCase()).toContain(label.toLowerCase());
          expect(text(main.querySelector('.hero .soon'))).toContain(label);
          if (lang === 'en') {
            expect(doc.querySelector('meta[name="description"]')!.getAttribute('content')).toMatch(p.not);
            expect(text(main.querySelector('.hero .say'))).toMatch(p.key === 'community' ? /not open yet/i : /none of it is in the app yet/i);
          }
        });

        test('every section carries the label', () => {
          for (const s of main.querySelectorAll(':scope > section')) {
            const labels = [...s.querySelectorAll('.pv, .soon')].map(text);
            expect(labels.some((l) => l.startsWith(label)), `section #${s.id} (${lang}) has no "${label}" label`).toBe(true);
          }
        });

        test('every mockup screen carries the label, right on it', () => {
          const imgs = [...main.querySelectorAll('img')];
          expect(imgs.length).toBeGreaterThan(10);
          for (const img of imgs) {
            const holder = img.closest('.c-crop, .pv-w, figure');
            expect(holder, `${img.getAttribute('src')} is in no labelled holder`).toBeTruthy();
            expect(text(holder!.querySelector('.pv')), `${img.getAttribute('src')} (${lang})`).toBe(label);
          }
          // The phones and windows the scripts fill (no <img> in the HTML) are labelled too.
          for (const dev of main.querySelectorAll('.dev')) {
            const holder = dev.closest('.pv-w, .c-crop, .c-ph, .c-win, figure') ?? dev.parentElement!;
            expect(holder.querySelector('.pv') ?? holder.parentElement!.querySelector('.pv'), `a device in #${dev.closest('section')?.id} (${lang}) has no label`).toBeTruthy();
          }
        });

        test('mockups are local webp files with their size, loaded lazily, with words for who cannot see them', () => {
          for (const img of main.querySelectorAll('img')) {
            const src = img.getAttribute('src')!;
            expect(src).toMatch(new RegExp(`^/shots/${p.shots}/[\\w@-]+\\.webp$`));
            expect(existsSync(path.join(SITE, 'public', src)), src).toBe(true);
            expect(Number(img.getAttribute('width'))).toBeGreaterThan(0);
            expect(Number(img.getAttribute('height'))).toBeGreaterThan(0);
            expect(img.getAttribute('loading')).toBe('lazy');
            expect(img.getAttribute('alt')!.length, src).toBeGreaterThan(10);
          }
        });

        test('nothing reads as live: no sign-up door of its own, no form that posts', () => {
          expect(main.querySelectorAll('a[href*="start=signup"], [data-web-cta]')).toHaveLength(0);
          for (const f of main.querySelectorAll('form')) {
            expect(f.getAttribute('action'), 'a form with an address').toBeNull();
            expect(f.getAttribute('method')).toBeNull();
          }
          expect(text(main)).not.toMatch(/\bStart free\b|\bSign up\b|\bJoin now\b/);
        });

        test('search engines: canonical, hreflang for the three languages, JSON-LD, a share card', () => {
          const url = SITE_ORIGIN + pathIn(pagePath(p.rel), lang);
          expect(doc.querySelector('link[rel="canonical"]')!.getAttribute('href')).toBe(url);
          for (const l of LANGS) {
            expect(doc.querySelector(`link[rel="alternate"][hreflang="${l}"]`)!.getAttribute('href')).toBe(SITE_ORIGIN + pathIn(pagePath(p.rel), l));
          }
          const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? ''));
          expect(JSON.stringify(ld)).toContain('BreadcrumbList');
          expect(doc.querySelector('meta[property="og:image"]')!.getAttribute('content')).toBe(SITE_ORIGIN + cardPath(p.rel, lang));
          expect(existsSync(path.join(SITE, 'public', cardPath(p.rel, lang))), `share card ${cardPath(p.rel, lang)}`).toBe(true);
        });
      });
    }

    test('is in the sitemap in three languages, and in llms.txt', () => {
      const xml = sitemapXml(() => '2026-12-11');
      for (const lang of LANGS) expect(xml).toContain(`<loc>${SITE_ORIGIN}${pathIn(pagePath(p.rel), lang)}</loc>`);
      expect(llmsTxt()).toContain(`${SITE_ORIGIN}${pagePath(p.rel)}`);
    });
  });
}

describe('the agencies form sends nothing by itself', () => {
  const doc = built('agencies/index.html', 'en');
  test('it says so, and the only way out is the visitor’s own email to ciao@bandwith.fun', () => {
    const form = doc.querySelector('#form')!;
    expect(text(form)).toMatch(/nothing you type here is sent from this page/i);
    expect(doc.querySelector('#mailit')!.getAttribute('href')).toMatch(/^mailto:ciao@bandwith\.fun\?subject=/);
    expect(text(doc.querySelector('#thanks'))).toMatch(/Nothing was sent yet/);
  });
});

/**
 * What the scripts write (results, statuses, form replies) is English in the source and goes through the
 * dictionaries in the browser. A string a script can show must have Italian and Spanish words: here, the ones
 * each script keeps in its lists; the e2e suite (e2e/site/previews.spec.ts) reads the misses in a real browser.
 */
describe('the pictures of screens are in English: on Italian and Spanish pages their labels say so', () => {
  // The note is written by look/preview.css (::after) on the label of every picture and device frame.
  const HOSTS = ['.c-crop', '.pv-w', 'figure', '.c-wl', '.c-tag'];
  const noted = (doc: Document) => new Set(doc.querySelectorAll(HOSTS.map((h) => `#main ${h} .pv`).join(', ')));
  const css = readFileSync(path.join(SITE, 'src/look/preview.css'), 'utf8');

  test('the style sheet says it in Italian and Spanish, with the dictionaries’ words, and adds nothing in English', () => {
    for (const lang of ['it', 'es'] as const) {
      const words = DICT[lang]['screens in English'];
      expect(words, lang).toBeTruthy();
      expect(css).toContain(`html[lang="${lang}"] :is(${HOSTS.join(',')}) .pv::after{content:"· ${words}"`);
    }
    expect(DICT.it['screens in English']).not.toBe(DICT.es['screens in English']);
    expect(css).not.toMatch(/\[lang="en"\][^{]*\.pv::after/);
    expect(css.match(/\.pv::after\{content:"[^"]/g)).toHaveLength(2);
  });

  for (const p of PREVIEWS) {
    test(`/${p.key}/: every picture and every device frame has a label that carries the note; section labels do not`, () => {
      const doc = built(p.rel, 'it');
      const set = noted(doc);
      expect(set.size).toBeGreaterThan(10);
      for (const img of doc.querySelectorAll('#main img')) {
        const own = img.closest('.c-crop, .pv-w, figure')?.querySelector('.pv');
        expect(own && set.has(own), img.getAttribute('src')!).toBe(true);
      }
      for (const dev of doc.querySelectorAll('#main .dev')) {
        const holder = dev.closest('.pv-w, .c-crop, .c-ph, .c-win, figure') ?? dev.parentElement!;
        const own = holder.querySelector('.pv') ?? holder.parentElement!.querySelector('.pv');
        expect(own && set.has(own), `a device in #${dev.closest('section')?.id}`).toBe(true);
      }
      // a section's own label sits right before its heading, and stays as it is
      for (const pv of set) expect(pv.nextElementSibling?.matches('h2, h1')).not.toBe(true);
      for (const s of doc.querySelectorAll('#main > section')) {
        const first = s.querySelector('.pv, .soon')!;
        expect(set.has(first), `#${s.id}`).toBe(false);
      }
    });
  }
});

describe('nothing asks for an email to wait in line', () => {
  // BandWith is official and keeps no waiting list (owner, 12-11): Community says where it opens and links to the app.
  test('community: no field or form in the page or in what its script writes', () => {
    const doc = built(PAGES.community, 'en');
    // (the one form left is the "Your page in four answers" demo: a name and three picks, saved nowhere)
    expect(doc.querySelectorAll('#main input[type="email"], #opens form, #opens input')).toHaveLength(0);
    expect([...doc.querySelectorAll('#main form')].map((f) => f.id)).toEqual(['yf']);
    const src = readFileSync(path.join(SITE, 'src/look3d/community.ts'), 'utf8');
    expect(src).not.toMatch(/<form|type="email"|Tell me when/);
    expect(src).toContain('<span>See the app today</span>');
  });
});

/**
 * 12-26 (owner: "take them off the menu and the home"): until they exist, the community, the band's page and the
 * agencies are one line in the footer. Their pages stay online, at their addresses and in the sitemap.
 */
describe('what is not built yet stays out of the way', () => {
  const LINKS = ['/community/', '/community/#yours', '/agencies/'];
  for (const lang of LANGS) {
    const pre = lang === 'en' ? '' : `/${lang}`;
    test(`${lang}: no trace in the menu of any page, in the title or on the home`, () => {
      for (const rel of Object.values(PAGES)) {
        const nav = built(rel, lang).querySelector('header.nav')!;
        expect([...nav.querySelectorAll('a')].map((a) => a.getAttribute('href')!).filter((h) => /\/(community|agencies)\//.test(h)), rel).toEqual(
          // the language switch of the two pages leads to the same page in another language
          /^(community|agencies)\//.test(rel) ? [...nav.querySelectorAll('[data-lang-switch] a')].map((a) => a.getAttribute('href')) : []);
      }
      const main = built(PAGES.home, lang).querySelector('main')!;
      expect(main.querySelectorAll('a[href*="community"], a[href*="agencies"], #page, #sub, #agency, #pick')).toHaveLength(0);
      expect(text(main)).not.toMatch(lang === 'en' ? /communit|agenc|coming soon/i : lang === 'it' ? /communit|agenzi|prossimamente/i : /comunidad|agencia|próximamente/i);
    }, 60_000); // every page: slow on a busy machine
    test(`${lang}: the footer of every page says what's next, with links that lead somewhere`, () => {
      for (const rel of Object.values(PAGES)) {
        const line = built(rel, lang).querySelector('footer .ftn')!;
        expect(text(line.querySelector('span')), rel).toBe(said('What’s next', lang));
        expect([...line.querySelectorAll('a')].map((a) => a.getAttribute('href')), rel).toEqual(LINKS.map((h) => pre + h));
      }
      expect(built(PAGES.community, lang).getElementById('yours')).not.toBeNull();
    }, 60_000); // every page: slow on a busy machine
  }
  test('both pages are still in the sitemap, in the three languages', () => {
    const xml = sitemapXml(() => '2027-01-01');
    for (const p of ['community', 'agencies']) for (const pre of ['', 'it/', 'es/']) expect(xml).toContain(`<loc>https://bandwith.fun/${pre}${p}/</loc>`);
  });
});

describe('what the scripts write has Italian and Spanish words', () => {
  const src = (f: string) => readFileSync(path.join(SITE, 'src/look3d', f), 'utf8');
  const keysOf = (code: string, re: RegExp) => [...code.matchAll(re)].map((m) => m[1]);

  test('community: the three sentences, the questions, the words to pick', () => {
    const code = src('community.ts');
    const says = keysOf(code, /say: '([^']+)'/g);
    const asks = keysOf(code, /\['((?:Which|Where|What|About)[^']+\?)'/g);
    expect(says).toHaveLength(3);
    expect(asks.length).toBeGreaterThanOrEqual(8);
    for (const lang of ['it', 'es'] as const) {
      for (const k of [...says, ...asks]) expect(DICT[lang][k], `${lang}: ${k}`).toBeTruthy();
      // every slot of a sentence survives the translation
      for (const k of says) expect((DICT[lang][k].match(/\[\w\]/g) ?? []).sort()).toEqual((k.match(/\[\w\]/g) ?? []).sort());
    }
  });

  test('agencies: the statuses, the night’s log and the form’s replies', () => {
    const code = src('agencies.ts');
    const log = keysOf(code.slice(code.indexOf('const LOG')), /\[\d+, '([^']+)'\]/g).slice(0, 12);
    const errs = keysOf(code.slice(code.indexOf('E = {')), /: '([^']+)'/g).slice(0, 5);
    expect(log).toHaveLength(12);
    expect(errs).toHaveLength(5);
    for (const lang of ['it', 'es'] as const) {
      for (const k of [...log, ...errs, 'Is free', 'Is busy', 'Date on hold', 'Waiting', 'You can tell us later']) expect(DICT[lang][k], `${lang}: ${k}`).toBeTruthy();
    }
  });
});
