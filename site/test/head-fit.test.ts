/**
 * A feature page's headline fits the screen before any script runs: the build
 * stamps the longest line's length (--n, after translation) on the h1 and CSS
 * caps the size from it. fitHead() (look3d/kit.ts) only fine-tunes it later.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';
import path from 'path';
import { englishPage, SITE_ROOT } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

describe('feature headline pre-fit', () => {
  for (const lang of ['en', 'it', 'es'] as const) {
    for (const rel of ['features/money/index.html', 'app/index.html']) {
      test(`${lang} ${rel}: --n is the longest translated line`, () => {
        const doc = new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
        const h1 = doc.querySelector<HTMLElement>('.hero.fh h1')!;
        const longest = Math.max(...[...h1.querySelectorAll('.l > b')].map((b) => b.textContent!.trim().length));
        expect(h1.getAttribute('style') ?? '').toContain(`--n:${longest}`);
      }, 120_000);
    }
  }
  test('the CSS caps every headline size by --fit', () => {
    const css = readFileSync(path.join(SITE_ROOT, 'src/look/kit.css'), 'utf8');
    const sizes = css.match(/\.hero\.fh h1\{font-size:[^;}]+/g)!;
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) expect(s).toContain('var(--fit');
    expect(css).toMatch(/--fit:calc\(/);
  });
});

test('no-script demo pictures shrink to the screen', () => {
  const css = readFileSync(path.join(SITE_ROOT, 'src/look/style.css'), 'utf8');
  expect(css).toMatch(/noscript img\{max-width:100%;height:auto\}/);
});
