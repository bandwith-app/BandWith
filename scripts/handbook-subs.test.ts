/**
 * #643 (US English says "sub") renamed deputies to subs in the app and the
 * Academy; the handbook kept "deputy" in 12 article titles, its prose (EN)
 * and the English UI labels it quotes (EN + IT). docs/handbook/build.py
 * only catches the titles, and only when the PDF is built.
 * Ids, data-ref and data-roles keep their technical names (art-add-a-deputy,
 * role "deputy"): they are not text a reader sees.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { SOURCE } from '../academy/content/source';

const chapters = (lang: 'en' | 'it') =>
  readdirSync(`docs/handbook/${lang}`)
    .filter((f) => f.endsWith('.html'))
    .map((f) => ({ file: `${lang}/${f}`, html: readFileSync(`docs/handbook/${lang}/${f}`, 'utf8') }));

/** The text a reader sees: tags (and their attributes) removed, until none is left. */
const stripTags = (html: string, by = '') => {
  let out = html;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(/<[^>]*>/g, by);
  }
  return out;
};
const text = (html: string) => stripTags(html, ' ');
/** Entities to characters; &amp; last, so nothing is unescaped twice. */
const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

describe('handbook: subs, as the app and the Academy say since #643', () => {
  it('every English article heading is the Academy title', () => {
    const titles = new Map(SOURCE.flatMap((a) => a.articles.map((x) => [x.id, x.title] as const)));
    const wrong: string[] = [];
    for (const { file, html } of chapters('en'))
      for (const m of html.matchAll(/<h[23] id="art-([^"]+)"[^>]*>([\s\S]*?)<\/h[23]>/g)) {
        const want = titles.get(m[1]);
        if (want && decode(stripTags(m[2])) !== want) wrong.push(`${file} ${m[1]}: "${decode(m[2])}" ≠ "${want}"`);
      }
    expect(wrong).toEqual([]);
  });

  it('the English text a reader sees never says deputy', () => {
    const left = chapters('en').flatMap(({ file, html }) =>
      (text(html).replace(/\{deputy\}/g, "").match(/[^.]*\bdeput(?:y|ies)\b[^.]*/gi) ?? []).map((s) => `${file}: ${decode(s).slice(0, 120)}`),
    );
    expect(left).toEqual([]);
  });

  it('no UI label in either edition says deputy, because the app has none', () => {
    const app = execSync(`git grep -n -P "\\bt\\('[^']*\\b[Dd]eput(y|ies)\\b" -- src ':!**/__tests__/**' ':!*.test.*' || true`, {
      encoding: 'utf8',
    }).trim();
    expect(app).toBe('');
    const left = (['en', 'it'] as const).flatMap((lang) =>
      chapters(lang).flatMap(({ file, html }) =>
        (html.replace(/\{deputy\}/g, "").match(/<b class="ui">[^<]*\b[Dd]eput(?:y|ies)\b[^<]*<\/b>/g) ?? []).map((b) => `${file}: ${b}`),
      ),
    );
    expect(left).toEqual([]);
  });
});
