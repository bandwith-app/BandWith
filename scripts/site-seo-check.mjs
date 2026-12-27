#!/usr/bin/env node
/**
 * SEO check of the product site's priority pages, on the live domain or a preview.
 *
 *   node scripts/site-seo-check.mjs                      https://bandwith.fun
 *   node scripts/site-seo-check.mjs https://<preview>.vercel.app
 *   node scripts/site-seo-check.mjs http://127.0.0.1:5181   (pnpm preview:site)
 *   node scripts/site-seo-check.mjs --json …               one JSON object per URL
 *
 * For home, the app page, pricing, the FAQ, /get/, What's new, Band management app, Rehearsals, Songs, Live, Calendar and Quotes in
 * English, Italian and Spanish (39 URLs) it checks: HTTP status, final URL (no redirect), canonical,
 * the hreflang set (en, it, es, x-default, pointing at each other), <title>,
 * exactly one <h1>, no noindex (meta robots or X-Robots-Tag) and the URL in
 * sitemap.xml. Canonical, hreflang and sitemap always name https://bandwith.fun,
 * whatever host is checked. A Vercel preview sends X-Robots-Tag: noindex on
 * purpose: off the live domain that one is a warning, not a failure.
 * Site-wide: sitemap.xml served 200 as XML with no redirect, absolute https
 * URLs and a lastmod on each; the same file at sitemap-pages.xml; robots.txt open and naming both; llms.txt
 * linking the app page; the old /features/ index 301'd to /app/ (Vercel only:
 * a local vite preview has no redirects, so that line fails there).
 * Exit code 1 when any check fails. No dependencies (Node 18+).
 */
const ORIGIN = 'https://bandwith.fun';
const LANGS = ['en', 'it', 'es'];
const PATHS = ['/', '/app/', '/pricing/', '/faq/', '/get/', '/whats-new/', '/band-management-app/', '/features/rehearsals-polls/', '/features/songs/', '/features/stage/', '/features/calendar-gigs/', '/features/quotes-contracts/'];

const args = process.argv.slice(2);
const json = args.includes('--json');
const base = (args.find((a) => !a.startsWith('--')) ?? ORIGIN).replace(/\/+$/, '');
const live = new URL(base).hostname === 'bandwith.fun';

const pathIn = (p, l) => (l === 'en' ? p : `/${l}${p}`);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
const text = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => decode(new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? '');
const tags = (html, re) => [...html.matchAll(re)].map((m) => m[0]);

async function get(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'bandwith-site-seo-check' } });
  return { res, body: await res.text() };
}

async function main() {
  const { res: smRes, body: sitemap } = await get(`${base}/sitemap.xml`);
  const inSitemap = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()));
  let failed = false;
  const site = (ok, what) => { if (!ok) { failed = true; console.error(`✗ ${what}`); } };
  site(smRes.status === 200 && /<urlset/.test(sitemap), `sitemap.xml: HTTP ${smRes.status}, ${/<urlset/.test(sitemap) ? 'XML' : 'not a sitemap'}`);
  site(!smRes.redirected, `sitemap.xml redirected to ${smRes.url}`);
  site(/xml/.test(smRes.headers.get('content-type') ?? ''), `sitemap.xml served as ${smRes.headers.get('content-type')}`);
  site([...inSitemap].every((u) => u.startsWith(`${ORIGIN}/`)), 'sitemap.xml: a URL that is not absolute https://bandwith.fun');
  site((sitemap.match(/<lastmod>\d{4}-\d\d-\d\d/g) ?? []).length === inSitemap.size, 'sitemap.xml: a URL without lastmod');
  const { res: twRes, body: twin } = await get(`${base}/sitemap-pages.xml`);
  site(twRes.status === 200 && !twRes.redirected && /xml/.test(twRes.headers.get('content-type') ?? '') && twin === sitemap, `sitemap-pages.xml: HTTP ${twRes.status}, not the same XML as sitemap.xml`);
  const { res: rbRes, body: robots } = await get(`${base}/robots.txt`);
  site(rbRes.status === 200 && /^User-agent: \*\nAllow: \//m.test(robots) && ['sitemap.xml', 'sitemap-pages.xml'].every((f) => robots.includes(`Sitemap: ${ORIGIN}/${f}`)), 'robots.txt: not open, or a Sitemap line is missing');
  const { res: llRes, body: llms } = await get(`${base}/llms.txt`);
  site(llRes.status === 200 && llms.includes(`(${ORIGIN}/app/)`), 'llms.txt: missing, or no link to /app/');
  for (const lang of LANGS) {
    const old = await fetch(`${base}${pathIn('/features/', lang)}`, { redirect: 'manual', headers: { 'user-agent': 'bandwith-site-seo-check' } });
    const to = old.headers.get('location') ?? '';
    site(old.status === 301 || old.status === 308, `${pathIn('/features/', lang)}: HTTP ${old.status}, not a permanent redirect`);
    site(to.replace(/^https?:\/\/[^/]+/, '') === pathIn('/app/', lang), `${pathIn('/features/', lang)} goes to ${to || 'nowhere'}, not ${pathIn('/app/', lang)}`);
  }

  const rows = [];
  for (const p of PATHS) {
    for (const lang of LANGS) {
      const path = pathIn(p, lang);
      const want = `${ORIGIN}${path}`;
      const r = { url: `${base}${path}`, fails: [], warns: [] };
      try {
        const { res, body } = await get(r.url);
        r.status = res.status;
        r.final = res.url;
        if (res.status !== 200) r.fails.push(`HTTP ${res.status}`);
        if (res.redirected || res.url.replace(/\/+$/, '/') !== r.url) r.fails.push(`redirected to ${res.url}`);

        const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(body)?.[1] ?? '';
        const links = tags(head, /<link\b[^>]*>/gi);
        const metas = tags(head, /<meta\b[^>]*>/gi);

        const canon = links.filter((t) => /rel="canonical"/i.test(t)).map((t) => attr(t, 'href'));
        r.canonical = canon[0] ?? '';
        if (canon.length !== 1) r.fails.push(`${canon.length} canonical links`);
        else if (r.canonical !== want) r.fails.push(`canonical ${r.canonical}`);

        const alts = Object.fromEntries(links.filter((t) => /rel="alternate"/i.test(t) && /hreflang=/i.test(t)).map((t) => [attr(t, 'hreflang'), attr(t, 'href')]));
        const wantAlts = { ...Object.fromEntries(LANGS.map((l) => [l, `${ORIGIN}${pathIn(p, l)}`])), 'x-default': `${ORIGIN}${p}` };
        r.hreflang = Object.keys(alts).sort().join(',');
        for (const [l, href] of Object.entries(wantAlts)) if (alts[l] !== href) r.fails.push(`hreflang ${l}: ${alts[l] ?? 'missing'}`);
        for (const l of Object.keys(alts)) if (!(l in wantAlts)) r.fails.push(`hreflang ${l} not expected`);

        r.title = text(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '');
        if (!r.title) r.fails.push('no <title>');
        else {
          if (!r.title.includes('BandWith')) r.fails.push('title without BandWith');
          if (r.title.length > 65) r.warns.push(`title ${r.title.length} chars`);
        }
        const desc = metas.find((t) => /name="description"/i.test(t));
        r.description = desc ? attr(desc, 'content') : '';
        if (!r.description) r.fails.push('no meta description');
        else if (r.description.length > 160) r.warns.push(`description ${r.description.length} chars`);

        const h1s = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => text(m[1].replace(/<\/span>\s*<span class="line">/g, '</span> <span class="line">')));
        r.h1 = h1s[0] ?? '';
        if (h1s.length !== 1) r.fails.push(`${h1s.length} <h1>`);
        else if (!r.h1) r.fails.push('empty <h1>');

        const robotsMeta = metas.filter((t) => /name="(robots|googlebot)"/i.test(t)).map((t) => attr(t, 'content')).join(',');
        if (/noindex/i.test(robotsMeta)) r.fails.push(`meta robots ${robotsMeta}`);
        const xrt = res.headers.get('x-robots-tag') ?? '';
        if (/noindex/i.test(xrt)) (live ? r.fails : r.warns).push(`X-Robots-Tag ${xrt}`);
        r.noindex = /noindex/i.test(robotsMeta) || /noindex/i.test(xrt);

        r.inSitemap = inSitemap.has(want);
        if (!r.inSitemap) r.fails.push('not in sitemap.xml');
      } catch (e) {
        r.fails.push(`fetch failed: ${e.message}`);
      }
      if (r.fails.length) failed = true;
      rows.push(r);
    }
  }

  if (json) {
    for (const r of rows) console.log(JSON.stringify(r));
  } else {
    console.log(`SEO check · ${base} · ${new Date().toISOString().slice(0, 10)} · sitemap: ${inSitemap.size} URLs\n`);
    for (const r of rows) {
      const mark = r.fails.length ? 'FAIL' : r.warns.length ? 'warn' : 'ok  ';
      console.log(`${mark} ${r.url.replace(base, '') || '/'}  ${r.status ?? '-'}  “${r.title ?? ''}”`);
      console.log(`     h1: ${r.h1 ?? ''}`);
      for (const f of r.fails) console.log(`     ✗ ${f}`);
      for (const w of r.warns) console.log(`     ! ${w}`);
    }
    const bad = rows.filter((r) => r.fails.length).length;
    console.log(`\n${rows.length - bad} of ${rows.length} URLs pass${bad ? `, ${bad} fail` : ''}.`);
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
