/**
 * Search engines and AI assistants (SEO, GEO, AEO). Used by site/vite.config.ts,
 * site/tools/i18n.ts (applySeo on every page) and site/test/seo.test.ts.
 *
 * - applySeo: the share card (absolute og:image per page and language, Twitter
 *   card) and the Schema.org JSON-LD graph, built from the finished page in its
 *   own language, so the markup always says what the page shows. FAQPage
 *   markup sits on /faq/ and /get/ only (FAQ_SCHEMA): one URL per question.
 * - robots.txt, sitemap.xml (every page × language with hreflang alternates;
 *   the same file also at /sitemap-pages.xml, see SITEMAPS),
 *   llms.txt / llms-full.txt, and the hosting config (redirects, cache headers).
 * - 404.html: noindex, no canonical, never in the sitemap.
 */
import { execFileSync } from 'child_process';
import { JSDOM } from 'jsdom';
import { PAGES, SITE_ROOT, englishPage } from './pages';
import { LANGS, NATIVE, SITE_ORIGIN, pathIn, type Lang } from '../src/i18n/langs';
import { CHANNELS } from '../src/content/features';
import { DEFINITION } from '../src/content/answers';
import { APP_STORE_URL } from '../../src/lib/storeBanner';
import { operatingSystems } from '../src/content/store';
import { PLAY_URL, APP_URL, ACADEMY_HOME } from '../src/content/site';
import { STORE_HAS_V21, STORE_HAS_V22, V2, V21, V22, STORE_NAME, V2_FEATURES, dayIn, featuresEverywhere, inBothStores, v21News, v22News, v2News, whereV22 } from '../src/content/release';
import { CHAPTERS, FILM_DAY, FILM_SECONDS, FILM_YOUTUBE, OPENING, filmFile, filmThumb } from '../src/content/film';
import { FIGURES } from '../src/content/pricing';
import { APPS } from '../src/content/guides/compareData';

/** Indexed pages (English source files); each one also exists under /it/ and /es/. */
export const INDEXED: string[] = Object.values(PAGES);
export const NOT_FOUND = '404.html';
/** "What's new in BandWith 2.0": the release's own page. */
export const WHATS_NEW = 'whats-new/index.html';
/** The three-minute film's own page. */
export const FILM_PAGE = 'film/index.html';
/** The public page of a gig shared from the app, served for every /g/<code>: one file, never indexed, no language copies. */
export const GIG_PAGE = 'g/index.html';
/** The site's sitemap, one file at two addresses. Search Console kept saying "Couldn't fetch" for the
 *  first one without Googlebot ever asking for it (12-2026), so Google gets a new address; Bing and the
 *  others keep the one they know. */
export const SITEMAPS = ['sitemap.xml', 'sitemap-pages.xml'];
/** Pages outside the index: no canonical, no sitemap entry, no schema. */
export const UNLISTED = [NOT_FOUND, GIG_PAGE];

/** Public contact and official profiles for the Organization. Only pages that are BandWith's own and
 *  open to everyone (owner's OK 12-23): the founders' personal channels stay out, whatever they post. */
export const ORG_EMAIL = 'ciao@bandwith.fun';
export const SAME_AS: string[] = [
  'https://www.instagram.com/bandwith.fun/',
  'https://www.facebook.com/people/BandWith/61596970770140/',
  'https://x.com/BandWithFun',
  'https://www.tiktok.com/@getbandwith',
];
/** The app's own store pages: the same app, somewhere else. */
export const APP_SAME_AS: string[] = [APP_STORE_URL, PLAY_URL];

/** The day Pro and Bandleader start (the pricing page says it in words). */
export const PLANS_START = '2027-01-01';
/** The day the pages that answer a search went online. */
export const GUIDES_PUBLISHED = '2026-12-23';
/** The ones that came after the first five. */
/** The day the pages of this round go online: change it here. */
export const ROUND_PUBLISHED = '2026-12-24';
/** The day 2.0 and its site go online: one place for the whole site (content/release.ts). */
export const V2_PUBLISHED = V2.day;
export const PUBLISHED: Record<string, string> = {
  [WHATS_NEW]: V22.day, 'free-tools/index.html': V2_PUBLISHED, 'guides/index.html': V2_PUBLISHED, 'sheet-music-app/index.html': V2_PUBLISHED, 'guides/transpose-a-song/index.html': V2_PUBLISHED,
  'stage-plot-maker/index.html': '2026-12-24',
  ...Object.fromEntries(['setlist-maker', 'templates', 'templates/tech-rider', 'templates/band-contract', 'templates/band-invoice', 'guides/how-to-start-a-band', 'compare/onsong', 'bring-your-band'].map((p) => [`${p}/index.html`, ROUND_PUBLISHED])),
};
/** The pages that are a free tool, with its name. */
export const TOOLS: Record<string, { name: string; category: string }> = {
  'stage-plot-maker/index.html': { name: 'Stage plot maker', category: 'MusicApplication' }, 'setlist-maker/index.html': { name: 'Setlist maker', category: 'MusicApplication' },
  'templates/tech-rider/index.html': { name: 'Tech rider template', category: 'MusicApplication' },
  'guides/transpose-a-song/index.html': { name: 'Chord transposer', category: 'MusicApplication' },
  'templates/band-contract/index.html': { name: 'Band contract template', category: 'BusinessApplication' }, 'templates/band-invoice/index.html': { name: 'Band invoice template', category: 'BusinessApplication' },
};

/** The pages that are a service we do, with its name. */
const SERVICES: Record<string, string> = { 'bring-your-band/index.html': 'We type your song list' };

/** The pages whose Q&A carries FAQPage markup (every question marked up on one URL only). */
export const FAQ_SCHEMA: string[] = ['faq/index.html', 'get/index.html'];

/** The offer's availability: BandWith is official and open to everyone (12-11), no cap. */
export const OFFER_AVAILABILITY = 'https://schema.org/InStock';

/** Crawlers named in robots.txt: search engines and AI assistants, all let in. */
export const AI_CRAWLERS = [
  'Googlebot', 'Bingbot', 'DuckDuckBot', 'Applebot', 'Applebot-Extended', 'Google-Extended',
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User',
  'PerplexityBot', 'Perplexity-User', 'CCBot', 'Meta-ExternalAgent', 'MistralAI-User', 'cohere-ai', 'YouBot',
];

const pathOf = (rel: string) => '/' + rel.replace(/index\.html$/, '');
const urlOf = (rel: string, lang: Lang) => SITE_ORIGIN + pathIn(pathOf(rel), lang);
const ORG = `${SITE_ORIGIN}/#organization`;
const WEBSITE = `${SITE_ORIGIN}/#website`;
export const PAGE_LD_APP = `${SITE_ORIGIN}/#app`;
/** The web app's node in the graph. */
export const WEB_APP = `${SITE_ORIGIN}/#web-app`;
const APP = `${SITE_ORIGIN}/#app`;
/** The languages of the app and the Academy (the site: en, it, es). */
const APP_LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'];

/** The share card of a page: site/public/og/<key>-<lang>.jpg (site/tools/og-cards.mjs). */
export function cardKey(rel: string): string {
  if (rel === 'index.html' || UNLISTED.includes(rel)) return 'home';
  const m = /^features\/([a-z-]+)\//.exec(rel);
  // A page under another one has its own card: compare/bandhelper → compare-bandhelper.
  return m ? m[1] : rel.replace(/\/index\.html$/, '').replace(/\//g, '-');
}
export const cardPath = (rel: string, lang: Lang) => `/og/${cardKey(rel)}-${lang}.jpg`;

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * The head of a finished page (any language), after translation: share card
 * and JSON-LD. `tr` translates a known English string into the page language.
 */
export function applySeo(doc: Document, enRel: string, lang: Lang, tr: (s: string) => string): void {
  const head = doc.head;
  const meta = (sel: string) => head.querySelector(sel)?.getAttribute('content') ?? '';
  const add = (tag: string, attrs: Record<string, string>) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    head.appendChild(el);
    return el;
  };

  if (UNLISTED.includes(enRel)) {
    head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang], meta[property="og:url"]').forEach((n) => n.remove());
    if (!head.querySelector('meta[name="robots"]')) add('meta', { name: 'robots', content: 'noindex' });
  }

  // Share card.
  head.querySelectorAll('meta[property^="og:image"], meta[name^="twitter:"], meta[property="og:site_name"]').forEach((n) => n.remove());
  const title = norm(doc.title);
  const ogTitle = meta('meta[property="og:title"]') || title;
  const description = meta('meta[name="description"]');
  const ogDescription = meta('meta[property="og:description"]') || description;
  const image = SITE_ORIGIN + cardPath(enRel, lang);
  add('meta', { property: 'og:site_name', content: 'BandWith' });
  add('meta', { property: 'og:image', content: image });
  add('meta', { property: 'og:image:type', content: 'image/jpeg' });
  add('meta', { property: 'og:image:width', content: '1200' });
  add('meta', { property: 'og:image:height', content: '630' });
  add('meta', { property: 'og:image:alt', content: ogTitle });
  add('meta', { name: 'twitter:card', content: 'summary_large_image' });
  add('meta', { name: 'twitter:title', content: ogTitle });
  add('meta', { name: 'twitter:description', content: ogDescription });
  add('meta', { name: 'twitter:image', content: image });

  if (UNLISTED.includes(enRel)) return;

  // Schema.org graph.
  head.querySelectorAll('script[type="application/ld+json"]').forEach((n) => n.remove());
  const url = urlOf(enRel, lang);
  const home = SITE_ORIGIN + pathIn('/', lang);
  const org: Record<string, unknown> = {
    '@type': 'Organization', '@id': ORG, name: 'BandWith', url: `${SITE_ORIGIN}/`,
    logo: { '@type': 'ImageObject', url: `${SITE_ORIGIN}/brand/app-icon.png`, width: 1024, height: 1024 },
    description: tr(DEFINITION),
  };
  if (ORG_EMAIL) org.contactPoint = { '@type': 'ContactPoint', contactType: 'customer support', email: ORG_EMAIL, availableLanguage: APP_LANGS };
  if (ORG_EMAIL) org.email = ORG_EMAIL;
  if (SAME_AS.length) org.sameAs = SAME_AS;
  const website = {
    '@type': 'WebSite', '@id': WEBSITE, name: 'BandWith', url: `${SITE_ORIGIN}/`,
    inLanguage: LANGS, publisher: { '@id': ORG },
  };
  const free = { '@type': 'Offer', ...(enRel === 'pricing/index.html' ? { name: 'Free' } : {}), price: '0', priceCurrency: 'USD', availability: OFFER_AVAILABILITY, url: SITE_ORIGIN + pathIn('/get/', lang) };
  const app = {
    '@type': ['SoftwareApplication', 'MobileApplication'], '@id': APP, name: 'BandWith', alternateName: tr(STORE_NAME), url: home,
    description: tr(DEFINITION),
    applicationCategory: 'BusinessApplication',
    // The Apple systems only while the App Store has the app: the same switch the page reads (content/store.ts).
    operatingSystem: operatingSystems(),
    availableOnDevice: 'Phone, tablet, dual-screen phone, web browser',
    inLanguage: APP_LANGS,
    isAccessibleForFree: true,
    offers: enRel === 'pricing/index.html' ? [free, ...paidOffers(url)] : free,
    // The mobile app is the version both stores give; the web app (below) is the new one from the day of its release.
    ...(inBothStores(STORE_HAS_V22) ? { softwareVersion: V22.version, datePublished: V22.day } : inBothStores(STORE_HAS_V21) ? { softwareVersion: V21.version, datePublished: V21.day } : inBothStores() ? { softwareVersion: V2.version, datePublished: V2.day } : {}), releaseNotes: urlOf(WHATS_NEW, lang),
    installUrl: [APP_STORE_URL, PLAY_URL],
    downloadUrl: [APP_STORE_URL, PLAY_URL, APP_URL],
    featureList: featuresEverywhere().map(tr),
    sameAs: APP_SAME_AS,
    // The pictures the home shows (public/shots/app: English and Italian).
    screenshot: ['home', 'gig', 'live'].map((name) => `${SITE_ORIGIN}/shots/app/${name}.${lang === 'it' ? 'it' : 'en'}.webp`),
    publisher: { '@id': ORG },
  };

  // The same app in a browser: the new version from the day the site says so.
  const web = {
    '@type': 'WebApplication', '@id': WEB_APP, name: 'BandWith', url: APP_URL, isPartOf: { '@id': APP },
    applicationCategory: 'BusinessApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript',
    softwareVersion: V22.version, datePublished: V22.day, releaseNotes: urlOf(WHATS_NEW, lang), inLanguage: APP_LANGS,
    isAccessibleForFree: true, offers: free, featureList: V2_FEATURES.map(tr), publisher: { '@id': ORG },
  };

  // FAQPage once per question on the whole site: /faq/ (it shows every question of content/answers.ts)
  // and /get/ (its own "Before you sign up"). The home and channel pages show their questions without
  // the markup, so no question is marked up on two URLs.
  const shown = !FAQ_SCHEMA.includes(enRel) ? [] : [...doc.querySelectorAll('.faq__list details')].map((d) => {
    const s = d.querySelector('summary');
    // An answer written for both states of the App Store (content/store.ts): the one shown.
    return { q: norm(s?.textContent), a: norm((d.querySelector(':scope > p:not([hidden])') ?? s?.nextElementSibling)?.textContent) };
  }).filter((x) => x.q && x.a);

  const page: Record<string, unknown> = {
    '@type': shown.length ? ['WebPage', 'FAQPage'] : HUBS.includes(enRel) ? 'CollectionPage' : 'WebPage', '@id': `${url}#webpage`, url, name: title,
    description, inLanguage: lang, isPartOf: { '@id': WEBSITE }, about: { '@id': APP },
    primaryImageOfPage: { '@type': 'ImageObject', url: image, width: 1200, height: 630 },
  };
  const nodes: Record<string, unknown>[] = [org, website, app, web, page];

  const crumb = crumbName(enRel, title, tr);
  if (crumb) {
    page.breadcrumb = { '@id': `${url}#breadcrumb` };
    nodes.push({
      '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'BandWith', item: home },
        { '@type': 'ListItem', position: 2, name: crumb, item: url },
      ],
    });
  }
  // The pages that answer a search: who wrote them and when.
  if (GUIDE_FILES[enRel] && !SERVICES[enRel]) {
    // Never changed before it was published: a page is written some days before it goes online.
    const published = PUBLISHED[enRel] ?? GUIDES_PUBLISHED;
    if (shown.length) throw new Error(`${enRel}: one main entity per page, the article or the questions`);
    page.mainEntity = { '@id': `${url}#article` };
    nodes.push({
      '@type': 'Article', '@id': `${url}#article`, headline: norm(doc.querySelector('h1')?.textContent),
      description, inLanguage: lang, image, datePublished: published, dateModified: pageDate(enRel),
      author: { '@id': ORG }, publisher: { '@id': ORG }, mainEntityOfPage: { '@id': `${url}#webpage` },
      ...(enRel === 'compare/index.html' ? { mainEntity: { '@id': `${url}#apps` } } : {}),
      ...(TOOLS[enRel] ? { mainEntity: { '@id': `${url}#tool` } } : {}),
    });
  }
  // A thing we do for bands, free: a Service, not an article.
  if (SERVICES[enRel]) {
    page.mainEntity = { '@id': `${url}#service` };
    nodes.push({
      '@type': 'Service', '@id': `${url}#service`, name: tr(SERVICES[enRel]), url, description, provider: { '@id': ORG }, isRelatedTo: { '@id': APP },
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  }
  // The free tool of the page: what it is, that it runs in the browser and costs nothing.
  if (TOOLS[enRel]) {
    nodes.push({
      '@type': 'WebApplication', '@id': `${url}#tool`, name: tr(TOOLS[enRel].name), url, description, inLanguage: lang, applicationCategory: TOOLS[enRel].category,
      operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@id': ORG },
    });
  }
  // The lists behind "Free tools" and "Guides": the pages they lead to, in their order.
  if (HUBS.includes(enRel)) {
    const items = [...doc.querySelectorAll('[data-hub] a')];
    page.mainEntity = { '@id': `${url}#list` };
    nodes.push({
      '@type': 'ItemList', '@id': `${url}#list`, numberOfItems: items.length,
      itemListElement: items.map((a, i) => ({ '@type': 'ListItem', position: i + 1, name: norm(a.querySelector('b')?.textContent), url: SITE_ORIGIN + a.getAttribute('href') })),
    });
  }
  // The comparison: the apps in the order of its table. Names and official sites only, no scores.
  if (enRel === 'compare/index.html') {
    const list = APPS;
    nodes.push({
      '@type': 'ItemList', '@id': `${url}#apps`, itemListOrder: 'https://schema.org/ItemListOrderAscending', numberOfItems: list.length,
      itemListElement: list.map((a, i) => ({ '@type': 'ListItem', position: i + 1, name: a.name, url: a.url ?? `${SITE_ORIGIN}/` })),
    });
  }
  // The film's own page: the video is what the page is about, with its chapters and its words.
  if (enRel === FILM_PAGE) {
    page.mainEntity = { '@id': `${url}#video` };
    nodes.push({
      '@type': 'VideoObject', '@id': `${url}#video`, name: ogTitle, description, inLanguage: lang,
      thumbnailUrl: [SITE_ORIGIN + filmThumb(lang)], uploadDate: `${FILM_DAY}T12:00:00-05:00`, duration: `PT${Math.floor(FILM_SECONDS / 60)}M${FILM_SECONDS % 60}S`,
      contentUrl: SITE_ORIGIN + filmFile(lang), ...(FILM_YOUTUBE[lang] ? { sameAs: `https://www.youtube.com/watch?v=${FILM_YOUTUBE[lang]}` } : {}),
      transcript: [...OPENING, ...CHAPTERS.flatMap((c) => c.says)].map(tr).join(' '),
      isFamilyFriendly: true, publisher: { '@id': ORG }, about: { '@id': APP },
      hasPart: CHAPTERS.map((c, i) => ({ '@type': 'Clip', name: tr(c.name), startOffset: c.at, endOffset: CHAPTERS[i + 1]?.at ?? FILM_SECONDS, url: `${url}?t=${c.at}` })),
    });
  }
  if (shown.length) {
    page.mainEntity = shown.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }));
  }

  const script = doc.createElement('script');
  script.setAttribute('type', 'application/ld+json');
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replace(/</g, '\\u003c');
  head.appendChild(script);
}

/** Pro and Bandleader by month and by year, from the figures the pricing page shows. */
function paidOffers(url: string) {
  return ([['Pro', FIGURES.pro], ['Bandleader', FIGURES.bandleader]] as const).flatMap(([name, p]) =>
    ([['P1M', p.month], ['P1Y', p.year]] as const).map(([period, shown]) => {
      const price = shown.replace('$', '');
      return {
        '@type': 'Offer', name, price, priceCurrency: 'USD', availabilityStarts: PLANS_START, url,
        priceSpecification: { '@type': 'UnitPriceSpecification', price, priceCurrency: 'USD', billingDuration: period },
      };
    }));
}

/**
 * Short names of the pages that are not channels (breadcrumbs, llms.txt): their
 * <title> is written for search results, too long for a breadcrumb.
 */
const PAGE_NAMES: Record<string, string> = { ...Object.fromEntries(Object.entries(TOOLS).map(([page, t]) => [page, t.name])),
  'app/index.html': 'Features', 'community/index.html': 'Community', 'agencies/index.html': 'Agencies', 'get/index.html': 'Get the app', 'faq/index.html': 'Questions & answers', 'pricing/index.html': 'Pricing',
  // The pages that answer a search (content/guides/).
  'band-management-app/index.html': 'Band management app', 'compare/index.html': 'Compare apps', 'compare/bandhelper/index.html': 'BandWith vs BandHelper',
  'guides/split-band-pay/index.html': 'How to split band pay', 'guides/how-many-songs-in-a-setlist/index.html': 'How many songs in a setlist',
  'templates/index.html': 'Free templates', 'free-tools/index.html': 'Free tools', 'guides/index.html': 'Guides',
  'guides/how-to-start-a-band/index.html': 'How to start a band', 'sheet-music-app/index.html': 'Sheet music app', 'guides/transpose-a-song/index.html': 'How to transpose a song',
  'compare/onsong/index.html': 'An alternative to OnSong', 'bring-your-band/index.html': 'Bring your band', 'whats-new/index.html': 'What’s new in 2.2', [FILM_PAGE]: 'The film',
 };

/** The second breadcrumb step: the channel's name, or the page's short name (Get, FAQ). Home has none. */
function crumbName(enRel: string, title: string, tr: (s: string) => string): string | null {
  if (enRel === 'index.html') return null;
  const ch = CHANNELS.find((c) => enRel === `features/${c.slug}/index.html`);
  if (ch) return tr(ch.name);
  return PAGE_NAMES[enRel] ? tr(PAGE_NAMES[enRel]) : title.replace(/\s*·\s*BandWith$/, '');
}

export function robotsTxt(): string {
  const named = AI_CRAWLERS.map((bot) => `User-agent: ${bot}\nAllow: /\nDisallow: /api/\n`).join('\n');
  return (
    '# bandwith.fun: everything here is public, for people, search engines and AI assistants.\n' +
    `# About BandWith for language models: ${SITE_ORIGIN}/llms.txt\n\n` +
    'User-agent: *\nAllow: /\nDisallow: /api/\n\n' +
    named + '\n' +
    SITEMAPS.map((f) => `Sitemap: ${SITE_ORIGIN}/${f}\n`).join('')
  );
}

/** Where the words of the pages that answer a search live (content/guides/). */
const GUIDE_FILES: Record<string, string[]> = {
  'band-management-app/index.html': ['bandManagementApp'], 'compare/index.html': ['compare', 'compareData'], 'compare/bandhelper/index.html': ['compareBandhelper'],
  'guides/split-band-pay/index.html': ['splitBandPay'], 'guides/how-many-songs-in-a-setlist/index.html': ['songsInASetlist'],
  'stage-plot-maker/index.html': ['stagePlotMaker'],
  'setlist-maker/index.html': ['setlistMaker'],
  'templates/index.html': ['templates'], 'templates/tech-rider/index.html': ['techRider', 'templateParts'], 'templates/band-contract/index.html': ['bandContract', 'templateParts'], 'templates/band-invoice/index.html': ['bandInvoice', 'templateParts'],
  'guides/how-to-start-a-band/index.html': ['startABand', 'startABandList'], 'compare/onsong/index.html': ['compareOnsong'],
  'bring-your-band/index.html': ['bringYourBand', 'templateParts'],
  'whats-new/index.html': ['whatsNew'], 'sheet-music-app/index.html': ['sheetMusicApp'], 'guides/transpose-a-song/index.html': ['transposeASong'],
};

/** The two lists behind "Free tools" and "Guides" in the menu (content/guides/hubs.ts): a CollectionPage, not an article. */
export const HUBS: string[] = ['free-tools/index.html', 'guides/index.html'];

/** Where the words of every other page live (content/). */
const PAGE_FILES: Record<string, string[]> = {
  'index.html': ['home', 'homeData', 'homeAcademy', 'answers'], 'app/index.html': ['featurePage', 'features'], 'faq/index.html': ['answers'],
  'pricing/index.html': ['pricing', 'pricingRender'], 'community/index.html': ['community'], 'agencies/index.html': ['agencies'],
  [FILM_PAGE]: ['film', 'filmPage'],
};

/** What a page says and shows, as files of site/: its own page and its words. Not the header and the footer: a new menu is not a new page. */
export function pageSources(rel: string): string[] {
  const slug = /^features\/([a-z-]+)\//.exec(rel)?.[1];
  const files = slug ? [`pages/${slug}`, 'answers'] : HUBS.includes(rel) ? ['guides/hubs'] : GUIDE_FILES[rel]?.map((f) => `guides/${f}`) ?? PAGE_FILES[rel] ?? [];
  return [rel, ...files.map((f) => `src/content/${f}.ts`)];
}

/**
 * The day a page last changed for whoever reads it (YYYY-MM-DD), the same in every language: the last commit that touched its
 * sources, or today outside git. What was written after the site last went online comes out with 2.0, so it carries that day.
 */
export function pageDate(rel: string): string {
  let day = new Date().toISOString().slice(0, 10);
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...pageSources(rel)], { cwd: SITE_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(out)) day = out;
  } catch { /* not a git checkout */ }
  if (day > ROUND_PUBLISHED && day < V2_PUBLISHED) day = V2_PUBLISHED;
  const published = PUBLISHED[rel] ?? (GUIDE_FILES[rel] ? GUIDES_PUBLISHED : '');
  return day > published ? day : published;
}

export function sitemapXml(lastmod: (rel: string) => string = pageDate): string {
  const urls = INDEXED.flatMap((rel) => { const day = lastmod(rel); return LANGS.map((lang) => {
    const alts = [...LANGS.map((l) => [l, urlOf(rel, l)]), ['x-default', urlOf(rel, 'en')]]
      .map(([l, href]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${href}"/>`).join('\n');
    return `  <url>\n    <loc>${urlOf(rel, lang)}</loc>\n    <lastmod>${day}</lastmod>\n${alts}\n  </url>`;
  }); });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    urls.join('\n') + '\n</urlset>\n'
  );
}

const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function headOf(rel: string) {
  const html = englishPage(rel);
  const title = unesc(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
  const description = unesc(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '');
  return { title, description };
}
function pageName(rel: string, title: string) {
  if (rel === 'index.html') return 'Home';
  const ch = CHANNELS.find((c) => rel === `features/${c.slug}/index.html`);
  return ch ? ch.name : PAGE_NAMES[rel] ?? title.replace(/\s*·\s*BandWith$/, '');
}

/** Where to get the app, near the top of llms.txt and llms-full.txt: the two stores and the web app (as APP_SAME_AS in the JSON-LD). */
const GET_THE_APP = `Get BandWith: [App Store](${APP_STORE_URL}) for iPhone and iPad, [Google Play](${PLAY_URL}) for Android phones and tablets, or the web app at ${APP_URL} in any browser. One account for all three.`;

/** What a reader of llms.txt asks next: the version and its day, what changed, what it costs, which languages. */
const theFacts = () => [
  '## Facts',
  '',
  `- Name in the stores: ${STORE_NAME}`,
  `- Version: ${V22.version}, on the web since ${dayIn(V22.day, 'en')}. ${whereV22()}`,
  '- Runs on: iPhone, iPad, Android phones and tablets, any web browser',
  `- Price: the Free plan costs $0, has everything you need to play and doesn’t expire. From ${dayIn(PLANS_START, 'en')} its limits are 1 new client event a month, 1 admin and 1 GB of storage per band; Pro and Bandleader are optional. One admin pays for the band: members and subs never pay. Amounts: ${SITE_ORIGIN}/pricing/`,
  '- Languages of the app and of the guide: English, Italian, Spanish, French, German, Portuguese. This site: English, Italian, Spanish',
  '',
  `## What’s new in BandWith 2.2`,
  '',
  ...v22News().map((x) => `- ${x}`),
  '',
  `## What’s new in BandWith 2.1`,
  '',
  ...v21News().map((x) => `- ${x}`),
  '',
  `## What’s new in BandWith 2.0`,
  '',
  ...v2News().map((x) => `- ${x}`),
  `- The whole list: ${SITE_ORIGIN}/whats-new/`,
];

/** llms.txt (llmstxt.org): what BandWith is and where each topic lives, in Markdown. */
/** Previews of what is not in the app yet: last, under their own heading. */
export const NOT_BUILT: string[] = ['community/index.html', 'agencies/index.html'];
export function llmsTxt(): string {
  const line = (rel: string) => {
    const { title, description } = headOf(rel);
    return `- [${pageName(rel, title)}](${SITE_ORIGIN}${pathOf(rel)}): ${description}`;
  };
  const features = INDEXED.filter((r) => r.startsWith('features/'));
  const other = INDEXED.filter((r) => !r.startsWith('features/') && !NOT_BUILT.includes(r));
  return [
    '# BandWith',
    '',
    `> ${DEFINITION}`,
    '',
    GET_THE_APP,
    '',
    ...theFacts(),
    '',
    'BandWith is free to start: the Free plan stays free, and Pro and Bandleader are paid plans for bands that work with clients, or want the click apart from the backing track (' + SITE_ORIGIN + '/pricing/). Roles decide what each person sees: admins run the deal (client, quote, contract, every fee), members see their gigs and their own fee, subs see only the requests sent to them. The server enforces it.',
    '',
    '## Pages',
    '',
    ...other.map(line),
    '',
    '## Features',
    '',
    ...features.map(line),
    '',
    '## Docs',
    '',
    `- [BandWith Academy](${ACADEMY_HOME}en/): the full user guide, every screen for admins, members and subs, in English, Italian, Spanish, French, German and Portuguese.`,
    `- [BandWith Academy for language models](${ACADEMY_HOME}llms.txt): the guide's own llms.txt, with every article.`,
    '',
    '## Languages',
    '',
    ...LANGS.filter((l) => l !== 'en').map((l) => `- [${NATIVE[l]}](${SITE_ORIGIN}/${l}/): the same pages in ${NATIVE[l]}.`),
    '',
    '## Optional',
    '',
    `- [Full text](${SITE_ORIGIN}/llms-full.txt): every page of this site as plain text, with all the questions and answers.`,
    `- [Sitemap](${SITE_ORIGIN}/sitemap.xml)`,
    '',
    "## What's next (not in the app yet)",
    '',
    ...NOT_BUILT.map(line),
    '',
  ].join('\n');
}

/**
 * Blocks that become a line of the full text; skipped: demos, decorations,
 * controls, and whatever the HTML hides (`hidden`: the App Store door until
 * the app is out).
 */
const SKIP = '#try, #try-demo, [aria-hidden="true"], script, style, template, svg, form, button:not(.stp), nav, .crop, [role="img"], .sr-only, [data-hero-picks], [hidden]';
const BLOCKS = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'LI', 'SUMMARY', 'TABLE', 'FIGCAPTION', 'DL']);

function textOf(el: Element): string {
  let out = '';
  const walk = (n: Node) => {
    if (n.nodeType === 3) { out += n.textContent; return; }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    if (e.matches(SKIP)) return;
    if (e.tagName === 'BR') { out += ' '; return; }
    e.childNodes.forEach(walk);
    // Elements that sit side by side (a name and its message, a label and a line) read as separate words.
    if (!/^(EM|I|A|CODE|SMALL|ABBR|SUP|SUB|U|MARK|Q)$/.test(e.tagName)) out += ' ';
  };
  walk(el);
  return norm(out).replace(/ ([.,;:!?…’])/g, '$1');
}

function markdownOf(main: Element): string[] {
  const lines: string[] = [];
  const walk = (el: Element) => {
    for (const c of el.children) {
      if (c.matches(SKIP)) continue;
      if (!BLOCKS.has(c.tagName)) { walk(c); continue; }
      if (c.tagName === 'DL') {
        // a spec sheet: each term with its line
        for (const dt of c.querySelectorAll('dt')) {
          const dd = dt.nextElementSibling;
          lines.push(dd?.tagName === 'DD' ? `- **${textOf(dt)}**: ${textOf(dd)}` : `- ${textOf(dt)}`);
        }
        continue;
      }
      if (c.tagName === 'TABLE') {
        const rows = [...c.querySelectorAll('tr')].map((r) => [...r.children].map((x) => textOf(x) || ' '));
        if (rows.length) {
          lines.push('', `| ${rows[0].join(' | ')} |`, `|${rows[0].map(() => ' --- ').join('|')}|`, ...rows.slice(1).map((r) => `| ${r.join(' | ')} |`), '');
        }
        continue;
      }
      const t = textOf(c);
      if (!t) continue;
      if (c.tagName === 'H1') lines.push('', `# ${t}`, '');
      else if (c.tagName === 'H2') lines.push('', `## ${t}`, '');
      else if (c.tagName === 'H3' || c.tagName === 'H4' || c.tagName === 'SUMMARY') lines.push('', `### ${t}`, '');
      else if (c.tagName === 'LI') {
        const b = c.querySelector(':scope > b, :scope > a > b, :scope > .stp');
        // What comes after the bold words: a step's number sits before them.
        const rest = b ? norm(t.slice(t.indexOf(textOf(b)) + textOf(b).length)) : '';
        lines.push(b && rest ? `- **${textOf(b)}**: ${rest}` : `- ${t}`);
      } else lines.push('', t, '');
    }
  };
  walk(main);
  return lines;
}

/** llms-full.txt: every English page's text (no demos), with its URL. */
export function llmsFullTxt(pages: { rel: string; html: string }[]): string {
  const parts = [
    '# BandWith: the full text of bandwith.fun',
    '',
    `> ${DEFINITION}`,
    '',
    GET_THE_APP,
    '',
    ...theFacts(),
    '',
    `Every page of ${SITE_ORIGIN}, in English, as plain text. The same pages exist in Italian (${SITE_ORIGIN}/it/) and Spanish (${SITE_ORIGIN}/es/).`,
  ];
  const last = (p: { rel: string }) => Number(NOT_BUILT.includes(p.rel));
  for (const { rel, html } of [...pages].sort((a, b) => last(a) - last(b))) {
    const doc = new JSDOM(html).window.document;
    const main = doc.querySelector('main');
    if (!main) continue;
    parts.push('', '---', '', `URL: ${SITE_ORIGIN}${pathOf(rel)}`, `Title: ${norm(doc.title)}`, ...markdownOf(main));
  }
  return parts.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

type Redirect = { source: string; has?: { type: 'host'; value: string }[]; destination: string; permanent: true };
type Header = { source: string; headers: { key: string; value: string }[] };
type Rewrite = { source: string; destination: string };

/**
 * vercel.json for the site's static deploy (written into dist): one URL per
 * page (no-slash and /index.html redirect to the slash), long cache for hashed
 * files. No trailingSlash switch: it would also redirect /api/geo.
 */
export function hostingConfig(): { redirects: Redirect[]; rewrites: Rewrite[]; headers: Header[] } {
  const redirects: Redirect[] = [
    // The hosting's own address of this site is a copy of it: it goes to the real one. Private previews have other addresses.
    { source: '/:path(.*)', has: [{ type: 'host', value: 'bandwith-site.vercel.app' }], destination: `${SITE_ORIGIN}/:path`, permanent: true },
  ];
  for (const rel of INDEXED) {
    for (const l of LANGS) {
      const p = pathIn(pathOf(rel), l);
      if (p !== '/') redirects.push({ source: p.slice(0, -1), destination: p, permanent: true });
      redirects.push({ source: `${p}index.html`, destination: p, permanent: true });
    }
  }
  for (const l of LANGS) {
    const base = pathIn('/', l);
    // the old tools index is the app page now (every tool, one page)
    redirects.push({ source: `${base}features`, destination: `${base}app/`, permanent: true });
    redirects.push({ source: `${base}features/`, destination: `${base}app/`, permanent: true });
    // Posts paste the Get link with the next word stuck to it (/get/It’s): the person still gets the app.
    redirects.push({ source: `${base}get/:rest+`, destination: `${base}get/`, permanent: true });
  }
  return {
    redirects,
    // Every gig code is the one gig page; its script reads the code from the path.
    rewrites: [{ source: '/g/:code', destination: '/g/index.html' }],
    headers: [
      // No other site can show ours inside a page of its own, and the browser never guesses a file's type.
      // First: a rule below that sets the same header wins (the gig page's referrer).
      { source: '/(.*)', headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ] },
      // The link is the key to the page: never in a search index, never sent on as a referrer.
      { source: '/g/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Referrer-Policy', value: 'no-referrer' }] },
      { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/(shots|og|fonts|brand|icons|videos)/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
      { source: '/(llms|llms-full).txt', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }, { key: 'Content-Type', value: 'text/plain; charset=utf-8' }] },
    ],
  };
}

/** Everything the build writes next to the pages (site/dist), from the finished English pages. */
export function seoFiles(englishPages: { rel: string; html: string }[]): Record<string, string> {
  const sitemap = sitemapXml();
  return {
    'robots.txt': robotsTxt(),
    ...Object.fromEntries(SITEMAPS.map((f) => [f, sitemap])),
    'llms.txt': llmsTxt(),
    'llms-full.txt': llmsFullTxt(englishPages),
    'vercel.json': JSON.stringify(hostingConfig(), null, 2) + '\n',
  };
}
