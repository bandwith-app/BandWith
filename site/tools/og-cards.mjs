/**
 * Share cards (Open Graph / Twitter), 1200×630, one per page and language:
 * site/public/og/<key>-<lang>.jpg, named by tools/seo.ts (cardPath).
 * A card is the page's own first screen at 1200×630, in its language: the
 * headline and the 3D pads, with only the logo left in the header. So a card
 * always matches the page it shares.
 *
 * Run after a build (no server: the browser is handed site/dist as
 * https://bandwith.fun, the origin Typekit serves the display font to):
 *   pnpm build:site && node site/tools/og-cards.mjs
 * With names, only those pages (all languages): … og-cards.mjs compare guides-split-band-pay
 * The cards are committed, with the words each one shows (og-cards.json): site/test/seo.test.ts fails when
 * a card is missing, or when its page now says something else.
 */
import { chromium } from '@playwright/test';
import { JSDOM } from 'jsdom';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { cardWords } from './card-words.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(SITE, 'dist');
const OUT = path.join(SITE, 'public/og');
const WORDS = path.join(SITE, 'tools/og-cards.json');
const ORIGIN = 'https://bandwith.fun';
const TYPES = { '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.vtt': 'text/vtt' };

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = path.join(d, f);
  return statSync(p).isDirectory() ? walk(p) : f === 'index.html' ? [p] : [];
});

/** Only the logo stays in the header; the cards that come up (language, cookies, store) stay away. */
const CARD_CSS = `.nav nav,.nav .btn,#burger,.lsg,.cns,.sb,.iab,.gaddr button{display:none!important}.nav{transform:none!important}html{scrollbar-width:none}` +
  // the makers' first screen is short, with the tool right under it: on their cards, the headline and the pads alone
  `[data-tool] .hero.fh{min-height:100vh!important}`;

/** The picture once nothing moves any more: twice the same in a row, and with the pads on the right where the page has them (a black half is a small file). */
async function settled(page, pads) {
  let last = null;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(700);
    const shot = await page.screenshot({ type: 'png' });
    const same = last && shot.equals(last);
    last = shot;
    if (same && (!pads || (await page.screenshot({ type: 'png', clip: { x: 640, y: 90, width: 560, height: 540 } })).length > 25_000)) return true;
  }
  return false;
}

const only = process.argv.slice(2);
const words = existsSync(WORDS) ? JSON.parse(readFileSync(WORDS, 'utf8')) : {};
const failed = [];
const pages = walk(DIST).filter((f) => !f.includes(`${path.sep}404`));
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// reduced motion: the pads already in place and the first headline (no intro, no rotating words), the same card every run
const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
});
// Only this origin is local; the rest (Typekit) goes to the network, analytics and the database nowhere.
await ctx.route('**/*', (route) => {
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
  if (base.startsWith('g/')) continue; // the shared-gig page is never indexed: it uses the home's card
  const key = base === '' ? 'home' : base.startsWith('features/') ? base.split('/')[1] : base.replace(/\/$/, '').replace(/\//g, '-');
  if (only.length && !only.includes(key)) continue;
  // The card is the page's own first screen: its headline (already in this language) and the pads.
  const page = await ctx.newPage(); // a fresh tab per card: nothing carried over from the last page
  await page.goto(`${ORIGIN}${lang === 'en' ? '' : `/${lang}`}/${base}`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: CARD_CSS });
  await page.waitForTimeout(2500); // software WebGL draws the pads
  const pads = await page.evaluate(() => !!document.querySelector('.hero #gl, .hero ~ canvas, canvas#gl'));
  if (!(await settled(page, pads))) { failed.push(`${key}-${lang}`); await page.close(); continue; }
  const out = path.join(OUT, `${key}-${lang}.jpg`);
  await page.screenshot({ path: out, type: 'jpeg', quality: 84 });
  words[`${key}-${lang}`] = cardWords(new JSDOM(readFileSync(file, 'utf8')).window.document);
  console.log(path.relative(SITE, out));
  await page.close();
}
await browser.close();
writeFileSync(WORDS, `${JSON.stringify(Object.fromEntries(Object.entries(words).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`);
if (failed.length) { console.error(`NOT TAKEN, the pads never came to rest: ${failed.join(', ')}`); process.exit(1); }
