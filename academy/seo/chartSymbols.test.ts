/**
 * "Chart symbols" (owner, Dec 26): what a sign asks is explained here and nowhere else, so nothing the app
 * draws may be missing, and the order shown is the one the app plays.
 */
import { describe, expect, it } from 'vitest';
import { MUSIC_SYMBOLS, textSymbols } from '@/lib/musicSymbols';
import de from '@/lib/i18n/locales/de';
import es from '@/lib/i18n/locales/es';
import fr from '@/lib/i18n/locales/fr';
import it_ from '@/lib/i18n/locales/it';
import pt from '@/lib/i18n/locales/pt';
import { SOURCE } from '../content/source';
import { exampleLine, symbolExample } from '../content/symbolExamples';
import type { Article } from '../content/types';
import guideDe from '../content/i18n/de';
import guideEs from '../content/i18n/es';
import guideFr from '../content/i18n/fr';
import guideIt from '../content/i18n/it';
import guidePt from '../content/i18n/pt';
import { search } from '../src/search';

const ID = 'chart-symbols';
const english = SOURCE.flatMap((m) => m.articles).find((a) => a.id === ID)!;
const rowsOf = (a: Pick<Article, 'body'>) => a.body.flatMap((b) => (b.type === 'symbols' ? b.rows : []));

describe('Chart symbols, in the Academy', () => {
  it('has every sign a chart can draw, each with its name and one sentence', () => {
    const drawn = Object.values(MUSIC_SYMBOLS).filter((d) => d.render !== 'hidden' && d.id !== 'comment').map((d) => d.id);
    const rows = rowsOf(english);
    expect([...new Set(rows.map((r) => r.symbol))].sort()).toEqual([...drawn].sort());
    for (const r of rows) {
      expect(r.what, r.symbol).toBeTruthy();
      expect(r.text.replace(/\b[DN]\.[CS]\./g, 'DC').match(/[.!?](\s|$)/g), `${r.what}: ${r.text}`).toHaveLength(1);
    }
  });

  it.each([
    ['repeat-start', undefined, '1 2 3 2 3'],
    ['repeat-end', undefined, '1 2 1 2 3'],
    ['repeat-times', 3, '1 2 1 2 1 2'],
    ['ending', 1, '1 2 1 3'],
    ['ending', 2, '1 2 1 3'],
    ['repeat-bar', undefined, '1 1'],
    ['repeat-two-bars', undefined, '1 2 1 2'],
    ['segno', undefined, '1 2 3 2 3'],
    ['coda', undefined, '1 2 3 1 2 4'],
    ['to-coda', undefined, '1 2 3 1 2 4'],
    ['dc', undefined, '1 2 3 1 2 3'],
    ['dc-al-coda', undefined, '1 2 3 1 2 4'],
    ['dc-al-fine', undefined, '1 2 3 1 2'],
    ['dc-al-ending', 2, '1 2 1 3 1 3'],
    ['ds', undefined, '1 2 3 2 3'],
    ['ds-al-coda', undefined, '1 2 3 2 4'],
    ['ds-al-fine', undefined, '1 2 3 4 2 3'],
    ['ds-al-ending', 2, '1 2 3 2 4 2 4'],
    ['fine', undefined, '1 2 3 1 2'],
  ])('%s %s: played %s', (symbol, n, plays) => {
    const ex = symbolExample({ symbol, n })!;
    expect(ex.plays.join(' ')).toBe(plays);
    // The sign it explains is on its bars.
    const on = ex.bars.flatMap((b) => [...textSymbols(b.text).map((m) => m.id as string), b.repeatStart && 'repeat-start', b.repeatEnd && 'repeat-end', b.ending && 'ending', b.segno && 'segno', b.coda && 'coda', b.again === '%' && 'repeat-bar', b.again === '%%' && 'repeat-two-bars']);
    expect(on).toContain(symbol);
  });

  it('a sign that leaves the order as written has no order to show', () => {
    for (const symbol of ['fermata', 'no-chord', 'slash', 'section', 'double-bar']) expect(symbolExample({ symbol })).toBeNull();
    expect(exampleLine(symbolExample({ symbol: 'ending', n: 1 })!.bars)).toBe('|: 1 | 1. 2 :| 2. 3');
  });

  it('is found by the names musicians use', () => {
    for (const q of ['segno', 'coda', 'ritornello', 'D.S.', 'fermata', 'volta', 'repeat']) {
      const top = search(q).filter((h) => h.kind === 'article').slice(0, 3);
      expect(top.map((h) => (h.kind === 'article' ? h.article.id : '')), q).toContain(ID);
    }
  });

  it('in every language: the title the song’s page calls it by, and the words people look for', () => {
    const app = { it: [it_, guideIt], es: [es, guideEs], fr: [fr, guideFr], de: [de, guideDe], pt: [pt, guidePt] } as unknown as Record<string, [Record<string, string>, Record<string, { articles?: Article[] }>]>;
    for (const [lang, [dict, guide]] of Object.entries(app)) {
      const a = Object.values(guide).flatMap((m) => m.articles ?? []).find((x) => x.id === ID)!;
      expect(a.title, lang).toBe(dict['Chart symbols']);
      for (const k of ['segno', 'coda', 'ritornello', 'd.c.', 'd.s.', 'volta']) expect(a.keywords, lang).toContain(k);
    }
  });
});
