/**
 * Audit 12-15 D-18 (owner's decision): US English says "sub", not "deputy",
 * in all UI copy, the reply page and the Academy. Code identifiers
 * (deputy_requests, DeputyGigsList, 'deputy' roles, [[deputy-…]] article
 * ids, analytics screen names) are not copy and are not checked. The other
 * languages keep their own words.
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';
import { DEPUTY_STRINGS } from '@/deputy/strings';

const DICTIONARIES = await loadAllDictionaries();

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/lib/i18n/locales/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const ACADEMY_EN = import.meta.glob(['/academy/content/*.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const REPLY_PAGE = import.meta.glob(['/deputy.html'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const CALL = /\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');
/** The word in copy: not a slug (deputy-gigs), an id (deputy_id), a quoted role ('deputy') or a {deputy} placeholder. */
const WORD = /(?<![-\w/.#=[{'"])[Dd]eput(?:y|ies)(?![-\w/'"}])/;

describe('US English says "sub" (D-18)', () => {
  it('no t() string in the app says deputy', () => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      for (const m of text.matchAll(CALL)) {
        const key = unescape(m[1] ?? m[2]);
        if (WORD.test(key)) hits.push(`${file}: ${key}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('no dictionary key (the English text) says deputy', () => {
    const hits = Object.keys(DICTIONARIES.it).filter((k) => WORD.test(k.split('|')[0]));
    expect(hits).toEqual([]);
  });

  it('the reply page in English says sub', () => {
    expect(Object.values(DEPUTY_STRINGS.en).filter((v) => typeof v === 'string' && WORD.test(v))).toEqual([]);
    expect(Object.values(REPLY_PAGE)[0]).toContain('<title>Sub request · BandWith</title>');
  });

  it('the English Academy says sub', () => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(ACADEMY_EN)) {
      text.split('\n').forEach((line, i) => {
        // Comments and object keys (deputy: u('Sub')) are code.
        if (/^\s*(\/\/|\*|\/\*)/.test(line) || /^\s*deputy:/.test(line)) return;
        if (WORD.test(line)) hits.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
