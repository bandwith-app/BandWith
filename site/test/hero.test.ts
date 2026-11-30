import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { CHANNELS } from '../src/content/features';
import { PAGES } from '../src/content/pages';
import { pageHead, pageMain } from '../src/content/pageRender';
import { HERO_UI } from '../src/content/heroUi';
import { SHOT_FILES } from '../../academy/content/shotFiles';

/**
 * The channel hero shows the product, not decoration (owner, 11-30: "B, campo
 * lime"): the page's screen drawn in HTML on a lime field, numbered where to
 * look, and three notes in that order. No tile without content, no capture
 * shrunk until its text can't be read. What needs a browser (sizes, overflow,
 * the smallest font on screen) is in e2e/site/hero.spec.ts.
 */
const SITE = path.resolve(__dirname, '..');
const CSS = readFileSync(path.join(SITE, 'src/styles/fhero.css'), 'utf8');
const hero = (slug: string) => new JSDOM(`<main>${pageMain(slug)}</main>`).window.document.querySelector('section.fhero')!;

describe('channel hero: the product, drawn', () => {
  for (const c of CHANNELS) {
    describe(c.slug, () => {
      it('has a drawn screen on a lime field, with three numbered notes', () => {
        const ui = HERO_UI[c.slug];
        expect(ui, `HERO_UI['${c.slug}']`).toBeDefined();
        const h = hero(c.slug);
        const field = h.querySelector('.fh__field')!;
        expect(field, 'the lime field').not.toBeNull();
        const screen = field.querySelector('figure.hs')!;
        expect(screen.getAttribute('role')).toBe('img');
        expect(screen.getAttribute('aria-label')).toBe(ui.alt);
        // The drawing follows a real screen of the app.
        expect((SHOT_FILES[ui.from] ?? []).includes('phone'), `${ui.from}@phone`).toBe(true);
        // 1, 2, 3 on the screen, once each, and the notes in that order.
        expect([...screen.querySelectorAll('.hs-n')].map((n) => n.textContent).sort()).toEqual(['1', '2', '3']);
        const notes = [...field.querySelectorAll('ol.fh__notes > li.hn')];
        expect(notes.map((n) => n.querySelector('.hn__n')!.textContent)).toEqual(['1', '2', '3']);
        expect(notes.map((n) => [...n.classList].find((x) => x.startsWith('hn--')))).toEqual(['hn--lime', 'hn--paper', 'hn--ink']);
      });

      it('has no empty cell: every shape in the hero says something', () => {
        const h = hero(c.slug);
        // The old mark: six tiles, two of them always empty and the rest an icon over a word.
        expect(h.querySelectorAll('.mk__c, .mk__cells, .fhero__mark').length).toBe(0);
        for (const n of h.querySelectorAll('.hn')) {
          expect(n.querySelector('.hn__l')!.textContent!.trim().length, 'note label').toBeGreaterThan(2);
          expect(n.querySelector('.hn__t')!.textContent!.trim().length, 'note line').toBeGreaterThan(10);
        }
        const screen = h.querySelector('.hs')!;
        expect(screen.textContent!.replace(/\s+/g, ' ').trim().length, 'screen text').toBeGreaterThan(60);
        // No capture shrunk into the hero: the screen is text a visitor can read (and the translator translates).
        expect(h.querySelectorAll('img').length).toBe(0);
        expect(pageHead(c.slug)).not.toContain('rel="preload" as="image"');
      });

      it('uses the site’s US examples on its screen: no 24-hour clock, no placeholder, no euro', () => {
        const text = hero(c.slug).querySelector('.hs')!.textContent!;
        expect(text).not.toMatch(/\b([01]\d|2[0-3]):[0-5]\d\b(?!\s?[AP]M)/);
        expect(text).not.toMatch(/Client A|€|\bEUR\b/);
      });
    });
  }

  it('the screen is never drawn under 13px a unit, so its smallest text (0.78em) stays at 10px or more', () => {
    const fs = [...CSS.matchAll(/--f:\s*([^;]+);/g)].map((m) => m[1]);
    expect(fs.length).toBeGreaterThan(0);
    for (const v of fs) {
      const px = [...v.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
      // clamp(MIN, …, MAX) / max(MIN, …) / a plain size: the first px value is the floor.
      expect(px[0], v).toBeGreaterThanOrEqual(13);
    }
    // Every em size set inside the screen, times the 13px floor.
    const ems = [...CSS.matchAll(/\.hs[\w-]*[^{]*\{[^}]*font-size:\s*([\d.]+)em/g)].map((m) => Number(m[1]));
    expect(Math.min(...ems) * 13).toBeGreaterThanOrEqual(10);
  });

  it('every page has a content file (the hero list and the page list agree)', () => {
    expect(Object.keys(HERO_UI).sort()).toEqual(Object.keys(PAGES).sort());
  });
});
