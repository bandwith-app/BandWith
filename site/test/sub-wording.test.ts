/**
 * D-18 (owner): in US English the product says "sub" and "subs", never
 * "deputy" or "deputies". No English page, meta tag, title, alt text, aria
 * label, schema, llms file, script text (the dictionaries' English keys hold
 * every one) or CSS label may say deputy. Identifiers stay as they are: the
 * role key `deputy`, capture names (people-find-deputy), Academy URLs
 * (/a/find-a-deputy/) and class names are not copy, so attributes that are not
 * read out, and URLs, are left out of the scan. The Academy's own article
 * titles, which Home lists from the Academy's content, change with the Academy
 * and are left out too.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { PAGES, englishPage, SITE_ROOT } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { NOT_FOUND, GIG_PAGE, llmsTxt, llmsFullTxt } from '../tools/seo';
import { SOURCE } from '../../academy/content/source';
import it_ from '../src/i18n/dict/it.json';
import previewIt from '../src/i18n/dict/preview.it.json';

const WORD = /\bdeput(y|ies)\b/i;
/** Attributes a visitor reads or hears; ids, classes, data-*, href and src are identifiers. */
const READ_ATTRS = ['alt', 'aria-label', 'title', 'placeholder', 'aria-description'];

const ACADEMY_TITLES = SOURCE.flatMap((m) => [m.area.title, ...m.articles.map((a) => a.title)])
  .filter((t) => WORD.test(t))
  .sort((a, b) => b.length - a.length);
const withoutAcademyTitles = (s: string) => ACADEMY_TITLES.reduce((acc, t) => acc.split(t).join(''), s);
const withoutUrls = (s: string) => s.replace(/https?:\/\/[^\s)"'<>]+/g, '').replace(/(^|[\s("'])\/[\w\-./@#]+/g, '$1');

const offences = (label: string, text: string) => {
  const t = withoutAcademyTitles(withoutUrls(text));
  const out: string[] = [];
  const re = new RegExp(WORD.source, 'gi');
  for (let m = re.exec(t); m; m = re.exec(t)) out.push(`${label}: …${t.slice(Math.max(0, m.index - 50), m.index + 30).replace(/\s+/g, ' ')}…`);
  return out;
};

/** The words of a built page a visitor can read or hear: text, readable attributes, title, meta and JSON-LD. */
function visibleText(html: string): string {
  const { document } = new JSDOM(html).window;
  const parts: string[] = [document.title];
  for (const m of Array.from(document.querySelectorAll('meta[content]'))) {
    const key = m.getAttribute('name') ?? m.getAttribute('property') ?? '';
    if (/description|title|og:|twitter:/.test(key)) parts.push(m.getAttribute('content') ?? '');
  }
  for (const s of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) parts.push(s.textContent ?? '');
  for (const el of Array.from(document.querySelectorAll('script, style'))) el.remove();
  for (const a of READ_ATTRS) for (const el of Array.from(document.querySelectorAll(`[${a}]`))) parts.push(el.getAttribute(a) ?? '');
  parts.push(document.body?.textContent ?? '');
  return parts.join('\n');
}

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

const RELS = [...Object.values(PAGES), NOT_FOUND, GIG_PAGE];

describe('D-18: the English site says sub, never deputy', () => {
  it('every English page: text, alt and aria labels, title, meta, schema', () => {
    const found = RELS.flatMap((rel) => offences(rel, visibleText(finalizePage(englishPage(rel), rel, 'en'))));
    expect(found).toEqual([]);
  }, 120_000);

  it('llms.txt and llms-full.txt', () => {
    expect(offences('llms.txt', llmsTxt())).toEqual([]);
    const full = llmsFullTxt(Object.values(PAGES).map((rel) => ({ rel, html: finalizePage(englishPage(rel), rel, 'en') })));
    expect(offences('llms-full.txt', full)).toEqual([]);
  }, 120_000);

  it('text the scripts write (the English keys of the dictionaries)', () => {
    const keys = [...Object.keys(it_), ...Object.keys(previewIt)].filter((k) => !ACADEMY_TITLES.includes(k));
    expect(keys.flatMap((k) => offences('dict key', k))).toEqual([]);
  });

  it('labels drawn by CSS (content: "…")', () => {
    const css = walk(path.join(SITE_ROOT, 'src')).filter((f) => f.endsWith('.css'));
    const found = css.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/content:\s*"([^"]*)"/g)]
      .flatMap((m) => offences(path.relative(SITE_ROOT, f), m[1])));
    expect(found).toEqual([]);
  });
});
