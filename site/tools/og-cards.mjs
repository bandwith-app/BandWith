/**
 * Share cards (Open Graph / Twitter), 1200×630, one per page and language:
 * site/public/og/<key>-<lang>.jpg, named by tools/seo.ts (cardPath).
 * The text is the page's own og:title, already translated. The screen is the
 * page's own drawn hero (content/heroUi.ts, already translated in that
 * language's build) on its lime field, so a card always matches the page it
 * shares. Home, Get and FAQ have no channel hero: they borrow one (SOURCE).
 * The card is composed inside a built channel page, so the site's own CSS
 * draws the screen.
 *
 * Run after a build (no server: the browser is handed site/dist as
 * https://bandwith.fun, the origin Typekit serves the display font to):
 *   pnpm build:site && node site/tools/og-cards.mjs
 * The cards are committed; site/test/seo.test.ts fails when one is missing.
 */
import { chromium } from '@playwright/test';
import { readFileSync, readdirSync, statSync, mkdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(SITE, 'dist');
const OUT = path.join(SITE, 'public/og');
const ORIGIN = 'https://bandwith.fun';
const TYPES = { '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
/** Pages with no channel hero show this channel's screen. */
const SOURCE = { home: 'stage', get: 'calendar-gigs', faq: 'chat', pricing: 'quotes-contracts' };

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = path.join(d, f);
  return statSync(p).isDirectory() ? walk(p) : f === 'index.html' ? [p] : [];
});
const attr = (html, re) => (re.exec(html)?.[1] ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const logo = readFileSync(path.join(SITE, 'public/brand/bandwith-logo.svg'), 'utf8').replace(/fill="#050505"/g, 'fill="#ffffff"');

const CSS = `
html, body { overflow: hidden !important; }
#og { position: fixed; inset: 0; z-index: 2147483647; width: 1200px; height: 630px; overflow: hidden; background: #050505; color: #fff; font-family: var(--font-display); }
#og * { box-sizing: border-box; }
#og .og__copy { position: absolute; left: 72px; top: 64px; bottom: 64px; width: 560px; display: flex; flex-direction: column; }
#og .og__logo svg { height: 38px; width: auto; display: block; }
#og .og__tag { margin-top: auto; font-family: var(--font-mono); font-size: 22px; font-weight: 500; letter-spacing: .08em; text-transform: uppercase; color: var(--lime); display: flex; align-items: center; gap: 14px; }
#og .og__tag i { width: 12px; height: 12px; border-radius: 50%; background: var(--lime); box-shadow: 0 0 14px var(--lime); }
#og h1 { margin: 22px 0 0; font-weight: 700; line-height: .92; letter-spacing: -0.03em; text-transform: uppercase; }
#og p.og__sub { margin: 22px 0 0; font-family: var(--font-text); font-size: 28px; line-height: 1.2; color: rgba(255,255,255,.72); }
#og .og__url { margin-top: 30px; font-family: var(--font-mono); font-size: 18px; letter-spacing: .08em; text-transform: uppercase; color: rgba(255,255,255,.5); }
/* The hero's lime field, running off the bottom edge: the screen's top half is the picture. */
#og .og__field { position: absolute; left: 676px; right: 48px; top: 48px; height: 700px; display: flex; justify-content: center; padding: 44px 0 0; border-radius: 48px; background: var(--lime); }
#og .hs { --f: 15.5px; width: 25em; max-width: none; }
`;

function card({ title, sub, tag, size }) {
  return `<div class="og__field"></div><div class="og__copy">
  <div class="og__logo">${logo}</div>
  <div class="og__tag"><i></i>${esc(tag)}</div>
  <h1 style="font-size:${size}px">${esc(title)}</h1>
  ${sub ? `<p class="og__sub">${esc(sub)}</p>` : ''}
  <div class="og__url">bandwith.fun · Phone · Tablet · Web</div>
</div>`;
}

const pages = walk(DIST).filter((f) => !f.includes(`${path.sep}404`));
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
});
const page = await ctx.newPage();
// Only this origin is local; the rest (Typekit) goes to the network, analytics and the database nowhere.
await page.route('**/*', (route) => {
  const u = new URL(route.request().url());
  if (u.origin !== ORIGIN) return /typekit/.test(u.hostname) ? route.continue() : route.abort();
  if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"country":"US","region":"NY"}' });
  const p = u.pathname;
  const file = path.join(DIST, p.endsWith('/') ? `${p}index.html` : p);
  if (!file.startsWith(DIST)) return route.abort();
  try {
    return route.fulfill({ body: readFileSync(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
  } catch { return route.fulfill({ status: 404, body: '' }); }
});
for (const file of pages) {
  const rel = path.relative(DIST, file).split(path.sep).join('/');
  const m = /^(?:(it|es)\/)?(.*)index\.html$/.exec(rel);
  const lang = m[1] ?? 'en';
  const base = m[2];
  const key = base === '' ? 'home' : base.startsWith('features/') ? base.split('/')[1] : base.replace(/\/$/, '');
  const html = readFileSync(file, 'utf8');
  const og = attr(html, /<meta property="og:title" content="([^"]*)"/);
  const [title, ...rest] = og.split(' · ');
  const sub = rest.join(' · ');
  // A channel's label is its group and its name, two spans: "Play the show · Live".
  const ch = /class="label fhero__ch"[^>]*><span class="led"><\/span>(.*?)<\/p>/.exec(html)?.[1] ?? '';
  const chTag = [...ch.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((x) => attr(x[1], /([\s\S]*)/)).filter(Boolean).join(' · ');
  const tag = chTag || attr(html, /<p class="label[^"]*"[^>]*><span class="led"><\/span>([^<]*)</) || 'BandWith';
  const isHome = key === 'home';
  const t = isHome ? sub || title : title === 'BandWith' ? sub : title;
  const s = isHome ? '' : title === 'BandWith' ? '' : sub;
  const size = t.length > 22 ? 64 : t.length > 14 ? 80 : 96;
  // The channel page whose drawn screen goes on the card, in the card's language.
  const from = base.startsWith('features/') ? key : SOURCE[key] ?? 'stage';
  await page.goto(`${ORIGIN}${lang === 'en' ? '' : `/${lang}`}/features/${from}/`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(({ css, body }) => {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.append(st);
    const og = document.createElement('div');
    og.id = 'og';
    og.innerHTML = body;
    og.querySelector('.og__field').append(document.querySelector('.fhero figure.hs').cloneNode(true));
    document.body.append(og);
    window.scrollTo(0, 0);
  }, { css: CSS, body: card({ title: t, sub: s, tag, size }) });
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(OUT, `${key}-${lang}.jpg`);
  await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
  console.log(path.relative(SITE, out), '←', og, '· screen of', from);
}
await browser.close();
