/** /sheet-music-app/: true with and without the parts of a MusicXML score, and never one step ahead of the Academy. */
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { SCORES_LIVE } from '../src/content/site';
import { englishPage } from '../tools/pages';
import { sheetMusicApp } from '../src/content/guides/sheetMusicApp';
import { PAGE_SIZE } from '../../src/lib/songPage/pageLook';
import { MOST_PAGES, runOf } from '../../src/lib/pages/paper';
import { makeTranslator, translateTree } from '../src/i18n/translate';

const PARTS = /a part for each player|A part for every player|MuseScore|Sibelius|own part of a score|letter or a bar number/;
const body = (scores: boolean) => new JSDOM(`<main>${sheetMusicApp(scores)}</main>`).window.document.querySelector('main')!;

describe('sheet music on the site', () => {
  it('the switch of the site and the one of the Academy are the same', () => {
    expect(SCORES_LIVE).toBe(JSON.parse(readFileSync('academy/content/switches.json', 'utf8')).scores);
  });
  it('off, no page speaks of the parts; on, the page does', () => {
    expect(body(false).textContent).not.toMatch(PARTS);
    expect(body(true).querySelector('#parts')).not.toBeNull();
    expect(body(true).textContent).toMatch(/every player gets their own part/);
    if (!SCORES_LIVE) for (const p of ['sheet-music-app', 'features/songs', 'faq', 'features/stage']) expect(englishPage(`${p}/index.html`).replace(/<[^>]+>/g, ' '), p).not.toMatch(PARTS);
  });
  it('both states are written in Italian and Spanish', () => {
    for (const lang of ['it', 'es'] as const) for (const scores of [false, true]) {
      const dict = Object.assign({}, ...['', 'guides.'].map((f) => JSON.parse(readFileSync(`site/src/i18n/dict/${f}${lang}.json`, 'utf8'))));
      const say = makeTranslator(lang, dict), main = body(scores);
      main.querySelectorAll('[data-ios="soon"]').forEach((e) => e.remove()); // the build leaves it out (tools/i18n.ts)
      translateTree(main, say);
      expect([...say.misses], `${lang} ${scores}`).toEqual([]);
      expect(main.querySelector('#stand')!.textContent).not.toContain('Dark pages');
    }
  });
  it('says what it is not, and gives the source for the other app', () => {
    const t = body(SCORES_LIVE);
    expect(t.querySelector('#not')!.textContent).toMatch(/doesn’t read a photo into notes[\s\S]*doesn’t write music[\s\S]*doesn’t change a PDF’s key/);
    expect(t.querySelector('a[href^="https://forscore.co/"]')).not.toBeNull();
    expect(t.textContent).toContain(`up to ${MOST_PAGES} pages`);
  });
});

describe('what a page on the stand does', () => {
  const text = body(false).textContent!;
  it('dark pages are turned on by hand, and the size lasts while the pages are open', () => {
    expect(text).toMatch(/Turn on Dark pages/);
    expect(text).toMatch(/up to three times larger while they’re open/);
    expect(PAGE_SIZE.max).toBe(3);
  });
  it('the scores of the week stay on the device after one yes, and no limit is named for it', () => {
    expect(text).toMatch(/say yes once and the scores of your next seven days/);
    expect(text).not.toMatch(/\b5 MB/);
  });
});

/** The parts come from the song's words or chart (src/lib/pages/paper.ts): a PDF alone has none. */
describe('what moves the pages', () => {
  it('the app: no words and no chart, no parts; and a pedal steps songs', () => {
    expect(runOf({}).cells).toEqual([]);
    expect(runOf({ lyrics: '[Verse]\nla la' }).cells).toHaveLength(1);
  });
  it('every place that says the pages follow says what they follow', () => {
    const says = /words (or (the )?|and no )chart/;
    for (const p of ['index.html', 'sheet-music-app/index.html', 'features/songs/index.html', 'features/stage/index.html', 'faq/index.html', 'guides/transpose-a-song/index.html']) {
      const d = new JSDOM(englishPage(p)).window.document;
      d.querySelectorAll('script,style').forEach((e) => e.remove());
      const lines = [...d.querySelectorAll('p,li,td,dd,h3,span,meta[content]')].map((e) => (e.getAttribute('content') ?? e.textContent ?? '').replace(/\s+/g, ' '));
      const bare = lines.filter((t) => /pages? (?:that )?(?:move|follow|turn)|move the pages|follow the (?:music|song)/i.test(t) && !says.test(t) && !/Do the pages turn/.test(t));
      expect(bare, p).toEqual([]);
    }
    expect(body(false).textContent).toMatch(/A PDF on its own stays still, and you scroll it\. A page-turner pedal turns its pages too\./);
  });
});
