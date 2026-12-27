/**
 * Build-time languages (used by site/vite.config.ts and site/test/i18n.test.ts).
 *
 * The English pages are the source. Each one gets an Italian and a Spanish
 * copy at the same path under /it/ and /es/: site/it/** and site/es/** hold
 * generated one-line stubs (gitignored) so Vite has a file per page; the
 * stub's HTML is the English page, translated here.
 *
 * Every page (English too) gets <html lang>, a canonical URL, hreflang
 * alternates, og:locale and the EN · IT · ES switcher (<!--@lang-switch-->).
 * On /it/ and /es/ the text is translated (i18n/translate.ts), site links
 * keep the prefix and Guide links open the Academy in that language.
 */
import { paperHtml } from '../src/ui/paper/view';
import type { Paper } from '../src/ui/paper/form';
import { fromTemplate } from '../src/ui/setlistMaker/model';
import { makerHtml as setlistHtml } from '../src/ui/setlistMaker/view';
import { JSDOM } from 'jsdom';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'fs';
import path from 'path';
import { LANGS, OG_LOCALE, SITE_ORIGIN, NATIVE, localizeHref, pathIn, type Lang } from '../src/i18n/langs';
import { makeTranslator, translateTree, type Translator } from '../src/i18n/translate';
import { SAME } from '../src/i18n/same';
import { it } from '../src/i18n/dict/it';
import { es } from '../src/i18n/dict/es';
import { applySeo, cardKey, UNLISTED } from './seo';
import { APP_STORE_URL, appStoreUrlFrom } from '../../src/lib/storeBanner';
import { playUrlFrom } from '../src/content/site';
import { STORE_HAS_V2, dayIn, inBothStores, whereV2 } from '../src/content/release';
import { IOS_LIVE } from '../src/content/store';
import { fillFilm } from '../src/content/film';
import { listMailto } from '../src/content/guides/bringYourBand';

export const MIRROR_LANGS = LANGS.filter((l): l is Exclude<Lang, 'en'> => l !== 'en');
export const STUB = '<!--bw:mirror-->';

/** 'features/money/index.html' → '/features/money/'. */
export const pagePath = (rel: string) => '/' + rel.replace(/index\.html$/, '');

/** Which language a page file is in, and its English source file (relative to site/). */
export function pageOf(rel: string): { lang: Lang; enRel: string } {
  const m = /^(it|es)\/(.*)$/.exec(rel.split(path.sep).join('/'));
  return m ? { lang: m[1] as Lang, enRel: m[2] } : { lang: 'en', enRel: rel.split(path.sep).join('/') };
}

/** Writes the /it/ and /es/ stubs for every English page; returns their files (relative). */
export function writeMirrors(root: string, pages: string[]): string[] {
  const out: string[] = [];
  for (const lang of MIRROR_LANGS) {
    for (const rel of pages) {
      const file = path.join(root, lang, rel);
      mkdirSync(path.dirname(file), { recursive: true });
      const body = `${STUB}\n`;
      if (!existsSync(file) || readFileSync(file, 'utf8') !== body) writeFileSync(file, body);
      out.push(`${lang}/${rel}`);
    }
  }
  return out;
}

let translators: Record<string, Translator> | null = null;
export function translatorFor(lang: Exclude<Lang, 'en'>): Translator {
  translators ??= { it: makeTranslator('it', it, SAME), es: makeTranslator('es', es, SAME) };
  return translators[lang];
}

export function switcherHtml(enPath: string, lang: Lang) {
  const links = LANGS.map((l) =>
    `<a href="${pathIn(enPath, l)}" hreflang="${l}" lang="${l}" title="${NATIVE[l]}"${l === lang ? ' aria-current="page"' : ''}>${l.toUpperCase()}</a>`,
  ).join('');
  return `<nav class="lsw" data-lang-switch aria-label="Language">${links}</nav>`;
}

export type Misses = Map<string, Set<string>>;

/**
 * The finished HTML of a page in `lang`, from its English HTML (partials
 * already filled). `misses` collects untranslated units per page.
 */
/** The pages whose promises need 2.0: the tools, their overview, the questions, the two guides and the comparison that lean on them. */
export const V2_PAGES = /^(app|faq|band-management-app|sheet-music-app|features\/[a-z-]+|guides\/transpose-a-song|compare\/onsong|compare\/bandhelper)\/index\.html$/;

export function finalizePage(html: string, enRel: string, lang: Lang, misses?: Misses): string {
  // The 404 page answers any path: its switcher offers the three home pages.
  const enPath = UNLISTED.includes(enRel) ? '/' : pagePath(enRel);
  html = html.replace(/<!--@lang-switch-->/g, switcherHtml(enPath, lang));
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  doc.documentElement.lang = lang;

  // What depends on the App Store is written twice (content/store.ts). While the app is not there, the page holds both and
  // the browser picks; once it is, only the sentence of today goes out: no "on its way" left in the page, not even hidden.
  if (IOS_LIVE) doc.querySelectorAll('[data-ios="soon"]').forEach((el) => el.remove());
  doc.querySelectorAll<HTMLElement>('[data-ios]').forEach((el) => el.toggleAttribute('hidden', (el.getAttribute('data-ios') === 'live') !== IOS_LIVE));

  // What changes when a store has 2.0 (content/release.ts): "ios" stays once the App Store has it, "no-ios" until then.
  doc.querySelectorAll('[data-v2]').forEach((el) => {
    const [, no, store] = /^(no-)?(ios|android|both)$/.exec(el.getAttribute('data-v2')!)!;
    if ((store === 'both' ? inBothStores() : STORE_HAS_V2[store as 'ios' | 'android']) === !no) el.removeAttribute('data-v2'); else el.remove();
  });
  // A page that shows what only 2.0 can do says where 2.0 is, right under its first screen.
  if (!inBothStores() && V2_PAGES.test(enRel)) {
    doc.querySelector('main > .hero, main > section')!.insertAdjacentHTML('afterend', `<aside class="v2n"><div class="in"><p>This page shows version 2.0.</p><p>${whereV2()}</p><a href="/whats-new/">What’s new in 2.0</a></div></aside>`);
  }

  let tr = (s: string) => s;
  if (lang !== 'en') {
    const t = translatorFor(lang);
    tr = (s: string) => t.text(s) ?? s;
    t.misses.clear();
    translateTree(doc, t);
    if (misses) for (const m of t.misses) (misses.get(m) ?? misses.set(m, new Set()).get(m)!).add(`/${lang}${enPath}`);
    // The install guides exist in every site language: /videos/install/en/… → /videos/install/<lang>/…
    doc.querySelectorAll('video[poster], source[src]').forEach((el) => {
      for (const attr of ['poster', 'src']) {
        const v = el.getAttribute(attr);
        if (v?.startsWith('/videos/install/en/')) el.setAttribute(attr, v.replace('/videos/install/en/', `/videos/install/${lang}/`));
      }
    });
    // The app's pictures come in English and Italian (site/public/shots/app).
    if (lang === 'it') doc.querySelectorAll('img[src^="/shots/app/"]').forEach((el) => el.setAttribute('src', el.getAttribute('src')!.replace('.en.webp', '.it.webp')));
    doc.querySelectorAll('a[href]').forEach((a) => {
      if (a.closest('[data-lang-switch]')) return;
      const h = a.getAttribute('href')!;
      const out = localizeHref(h, lang);
      if (out !== h) a.setAttribute('href', out);
    });
  }

  // The film: this language's voice when there is one, its own subtitles always (content/film.ts).
  fillFilm(doc, lang, NATIVE[lang]);

  // An email link carries its subject and lines in the address: written again in the page's language.
  if (lang !== 'en') doc.querySelectorAll('a[data-list-mail]').forEach((a) => a.setAttribute('href', listMailto(tr)));

  // The example of a free template: its amounts, dates and sums are the language's own, so it is written again, not translated.
  doc.querySelectorAll<HTMLElement>('[data-paper]').forEach((el) => { el.innerHTML = paperHtml(el.dataset.paper as Paper['id'], tr, lang); });

  // The setlist maker too: its songs are not sentences, and no pattern of the dictionaries should have to read them.
  if (lang !== 'en') {
    const t = translatorFor(lang);
    const say = (x: string) => { const o = t.text(x); if (o == null && !t.skip(x) && misses) (misses.get(x) ?? misses.set(x, new Set()).get(x)!).add(`/${lang}${enPath}`); return o ?? x; };
    doc.querySelectorAll<HTMLElement>('[data-sl]').forEach((el) => { el.outerHTML = setlistHtml(fromTemplate('original', say), say); });
  }

  // The day of the release, as this language writes it (content/release.ts).
  doc.querySelectorAll<HTMLTimeElement>('time[data-day]').forEach((el) => { el.textContent = dayIn(el.getAttribute('datetime')!, lang); });
  // A store link says which page sent the visitor: Google Play's install referrer, the App Store's campaign once there is a token.
  doc.querySelectorAll('[data-stores] a[href*="play.google.com"]').forEach((a) => a.setAttribute('href', playUrlFrom('footer', `${cardKey(enRel)}-${lang}`)));
  doc.querySelectorAll(`a[href="${APP_STORE_URL}"]`).forEach((a) => a.setAttribute('href', appStoreUrlFrom(`site-${cardKey(enRel)}`)));

  const head = doc.head;
  head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang], meta[property="og:locale"], meta[property="og:locale:alternate"], meta[property="og:url"]').forEach((n) => n.remove());
  const add = (tag: string, attrs: Record<string, string>) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    head.appendChild(el);
  };
  const abs = (l: Lang) => SITE_ORIGIN + pathIn(enPath, l);
  add('link', { rel: 'canonical', href: abs(lang) });
  for (const l of LANGS) add('link', { rel: 'alternate', hreflang: l, href: abs(l) });
  add('link', { rel: 'alternate', hreflang: 'x-default', href: abs('en') });
  add('meta', { property: 'og:url', content: abs(lang) });
  add('meta', { property: 'og:locale', content: OG_LOCALE[lang] });
  for (const l of LANGS) if (l !== lang) add('meta', { property: 'og:locale:alternate', content: OG_LOCALE[l] });

  // Share card and Schema.org JSON-LD, from the page as it now reads (tools/seo.ts).
  applySeo(doc, enRel, lang, tr);
  // A feature headline fits before any script: the longest line, in this language, sizes it (look/kit.css --fit).
  doc.querySelectorAll<HTMLElement>('.hero.fh h1').forEach((h) => {
    const n = Math.max(0, ...[...h.querySelectorAll('.l > b')].map((b) => (b.textContent ?? '').trim().length));
    if (n) h.setAttribute('style', `${(h.getAttribute('style') ?? '').replace(/--n:\d+;?/, '')}--n:${n}`);
  });
  return dom.serialize();
}
