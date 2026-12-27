/**
 * The app's own screens on Home (12-26): under the title, and one for each of the five stories of 2.0. They come from
 * the store's pictures, in English and Italian; nothing of the old film, which showed the app from before, is left.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { finalizePage } from '../tools/i18n';
import { PAGES, SITE_ROOT, englishPage } from '../tools/pages';

const home = (lang: 'en' | 'it' | 'es') => new JSDOM(finalizePage(englishPage('index.html'), 'index.html', lang)).window.document;
/** Width and height of a lossy WebP. */
const size = (file: string) => {
  const b = readFileSync(file), at = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
  return [b.readUInt16LE(at + 3) & 0x3fff, b.readUInt16LE(at + 5) & 0x3fff];
};

describe('the app’s own screens on Home', () => {
  it.each(['en', 'it', 'es'] as const)('%s: one after the six questions, one for each story, with words for who cannot see it', (lang) => {
    const doc = home(lang);
    expect(doc.querySelectorAll('#peek img[src^="/shots/app/"]')).toHaveLength(1);
    const stories = [...doc.querySelectorAll('#new .st20 > li')];
    expect(stories).toHaveLength(5);
    for (const li of stories) {
      const link = li.querySelector('a')!.getAttribute('href')!, rel = link.replace(/^\/(it|es)(?=\/)/, '').slice(1) + 'index.html';
      expect(Object.values(PAGES), link).toContain(rel);
      expect(li.querySelectorAll('img')).toHaveLength(1);
    }
    for (const img of doc.querySelectorAll<HTMLImageElement>('main img[src^="/shots/app/"]')) {
      const src = img.getAttribute('src')!, file = path.join(SITE_ROOT, 'public', src);
      // Spanish shows the English screens until the store has Spanish ones.
      expect(src).toMatch(lang === 'it' ? /\.it\.webp$/ : /\.en\.webp$/);
      expect(existsSync(file), src).toBe(true);
      expect(size(file), src).toEqual([Number(img.getAttribute('width')), Number(img.getAttribute('height'))]);
      expect(img.getAttribute('alt')!.length, src).toBeGreaterThan(30);
    }
  }, 60_000);

  it('they come in pairs, English and Italian, and stay light', () => {
    const dir = path.join(SITE_ROOT, 'public/shots/app'), files = readdirSync(dir).filter((f) => f.endsWith('.webp'));
    expect(files.filter((f) => f.endsWith('.en.webp')).map((f) => f.replace('.en.', '.it.'))).toEqual(files.filter((f) => f.endsWith('.it.webp')));
    for (const f of files) expect(statSync(path.join(dir, f)).size, f).toBeLessThan(120_000);
  });

  it('the old film is gone: its files, and any page but Home and its own that names one', () => {
    for (const rel of Object.values(PAGES)) {
      const html = finalizePage(englishPage(rel), rel, 'en');
      expect(html, rel).not.toMatch(/one-gig(-1600|-800)?\.(mp4|jpg)|poster\.webp|0qUmNSsRBAQ|LGzhzEnhfZ4/);
      if (rel !== 'index.html' && rel !== 'film/index.html') expect(html, rel).not.toMatch(/videos\/film|VideoObject/);
    }
    for (const f of ['one-gig.mp4', 'one-gig-1600.jpg', 'one-gig-800.jpg', 'poster.webp']) expect(existsSync(path.join(SITE_ROOT, 'public/videos/film', f)), f).toBe(false);
  }, 60_000);
});
