/**
 * The public Academy pages wear bandwith.fun's look (academy/public/site-look.css):
 * the site's header, an ink head with the guide's search, the six languages in
 * the foot. Only the static pages link that stylesheet; the interactive guide,
 * in the apps and on the web, never loads it, and every rule is scoped to
 * body.ac, which only the static pages carry.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../src/langs';
import { buildSite } from './build';

const ACADEMY = path.resolve(__dirname, '..');
const CSS_HREF = '/academy/assets/index-test.css';
const LOOK = '/academy/site-look.css';
const { pages } = buildSite({ cssHref: CSS_HREF });

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });

describe('Academy static pages: the site look', () => {
  it('every page links the look after the guide stylesheet, on body.ac', () => {
    for (const p of pages) {
      const guide = p.html.indexOf(`href="${CSS_HREF}"`);
      const look = p.html.indexOf(`href="${LOOK}"`);
      expect(guide, p.path).toBeGreaterThan(0);
      expect(look, p.path).toBeGreaterThan(guide);
      expect(p.html, p.path).toContain('<body class="ac">');
    }
  });

  // 2026-12-27: on a 390px phone "Commencer gratuitement" and "Kostenlos starten" pushed the menu button out of the bar.
  it('the longest "Start free" gives way to the menu button on a phone', () => {
    const css = readFileSync(path.join(ACADEMY, 'public/site-look.css'), 'utf8');
    for (const [lang, width] of [['de', 430], ['fr', 500]]) {
      expect(css).toContain(`@media(max-width:${width}px){html[lang=${lang}] .ac .sn__btn{display:none}html[lang=${lang}] .ac .sn__burger{margin-left:auto}}`);
      expect(pages.find((p) => p.path === `/academy/${lang}/`)!.html).toContain(`<html lang="${lang}"`);
    }
  });

  it("every page has the site's header, the guide's search in its head and all six languages in the foot", () => {
    for (const p of pages) {
      const header = p.html.slice(p.html.indexOf('<header class="sn"'), p.html.indexOf('</header>', p.html.indexOf('<header class="sn"')));
      expect(header, p.path).toContain('href="https://bandwith.fun/"');
      // the new site's menu (12-11): the app page, not the old tools rack; Italian and Spanish pages go to their own language
      const site = p.path.startsWith('/academy/it/') ? 'https://bandwith.fun/it' : p.path.startsWith('/academy/es/') ? 'https://bandwith.fun/es' : 'https://bandwith.fun';
      expect(header, p.path).toContain(`href="${site}/app/"`);
      expect(header, p.path).toContain(`href="${site}/pricing/"`);
      expect(header, p.path).not.toContain('#rack');
      expect(header, p.path).toContain('aria-controls="sn-menu"');
      const main = p.html.slice(p.html.indexOf('<main'), p.html.indexOf('</main>'));
      const head = main.match(/<(header class="(?:article__head|pageHead)"|section class="hero")>[\s\S]*?<\/(header|section)>/);
      expect(head, p.path).not.toBeNull();
      expect(head![0], p.path).toMatch(/<a class="gopen" href="\/academy\/\?lang=[a-z]{2}#/);
      expect(head![0], p.path).toContain('<h1>');
      const foot = p.html.slice(p.html.indexOf('<footer class="foot">'));
      expect(foot.match(/hreflang="[a-z]{2}"/g)?.length ?? 0, p.path).toBe(LANGS.length - 1);
    }
  });

  it('an article keeps its crumbs, head, area list and body, in that order', () => {
    const p = pages.find((x) => x.path === '/academy/en/a/create-a-gig/')!;
    const at = (s: string) => p.html.indexOf(s);
    expect(at('<nav class="crumbs"')).toBeGreaterThan(at('<header class="article__head">'));
    expect(at('<aside class="toc">')).toBeGreaterThan(at('</header>'));
    expect(at('<div class="article__body">')).toBeGreaterThan(at('<aside class="toc">'));
    expect(p.html).toContain('<h1>Create a gig</h1>');
  });

  it('the interactive guide never loads the look', () => {
    const guide = [path.join(ACADEMY, 'index.html'), ...files(path.join(ACADEMY, 'src'))];
    for (const f of guide) expect(readFileSync(f, 'utf8'), f).not.toContain('site-look');
  });

  it('every rule of the look is scoped to the static pages', () => {
    const css = readFileSync(path.join(ACADEMY, 'public/site-look.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@media[^{]*\{/g, '');
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
    expect(selectors.length).toBeGreaterThan(50);
    for (const s of selectors) expect(/(^|\s)\.ac\b|body\.ac/.test(s), s).toBe(true);
  });
});
