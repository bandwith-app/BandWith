/**
 * The site has no photos (2026-11, kept by the new site 12-11): what gives a
 * page its rhythm is the brand's own mark, in 3D (the pads), and flat fields.
 * - No page points at a photo, the files and the credit are gone.
 * - A feature page's first screen is its words and the pads: no image.
 * In a browser: e2e/site/no-photos.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { PAGES as FILES, englishPage } from '../tools/pages';
import { CHANNELS } from '../src/content/features';
import { PAGES } from '../src/content/pages';

const SITE = path.resolve(__dirname, '..');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = path.join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

describe('no photos anywhere', () => {
  it('has no photo files and no folder for them', () => {
    expect(existsSync(path.join(SITE, 'public/photos'))).toBe(false);
  });

  it('no page loads a photo, as an image, a preload or a background', () => {
    for (const rel of Object.values(FILES)) {
      const html = englishPage(rel);
      expect(html, rel).not.toMatch(/\/photos\//);
      const doc = new JSDOM(html).window.document;
      // Every image is the product (an Academy capture), the brand, or an install guide's poster.
      const srcs = [...doc.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '');
      expect(srcs.filter((s) => !/^\/(shots|brand|videos|icons)\//.test(s)), rel).toEqual([]);
    }
  });

  it('no style or script still knows about photos', () => {
    const files = [...walk(path.join(SITE, 'src')), ...walk(path.join(SITE, 'partials'))].filter((f) => /\.(css|ts|html)$/.test(f));
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, path.relative(SITE, f)).not.toMatch(/\/photos\/|\.photo\b|class="photo|fhero__photo|nt--photo|photo--noise/);
    }
  });

  it('the footer credits no photographer', () => {
    const foot = readFileSync(path.join(SITE, 'partials/foot.html'), 'utf8');
    expect(foot).not.toMatch(/Unsplash|foot__credit|Photos on/);
    for (const lang of ['it', 'es']) expect(readFileSync(path.join(SITE, `src/i18n/dict/${lang}.json`), 'utf8')).not.toMatch(/Unsplash/);
  });
});

describe('a feature page’s first screen: its words and the pads, no picture', () => {
  for (const c of CHANNELS) {
    it(`${c.slug}: the headline and the lead in the page, the pads drawn by the script, no image to wait for`, () => {
      const p = PAGES[c.slug];
      const doc = new JSDOM(englishPage(`features/${c.slug}/index.html`)).window.document;
      const hero = doc.querySelector('main > section.hero')!;
      expect(hero.querySelector('canvas#gl')!.getAttribute('aria-hidden')).toBe('true');
      expect([...hero.querySelectorAll('h1 .l')].map((l) => l.textContent)).toEqual(p.hero.heading.lines);
      expect(hero.querySelector('.say p')!.textContent).toBe(p.hero.lead);
      expect(hero.querySelectorAll('img')).toHaveLength(0);
      // "Try it here" lands on the demo, which keeps its own styles inside .old.
      if (p.demo) {
        expect(hero.querySelector('.cta a.btn')!.getAttribute('href')).toBe('#try');
        expect(doc.querySelector('section#try #try-demo.old')).not.toBeNull();
      }
    });
  }
});
