/**
 * U2.3: the mode has one user-facing name, "Live", in every language. No app
 * string, dictionary, What's new line, Academy page (6 languages) or handbook
 * page (en, it) calls it "Stage mode" / "live mode" (or the old translated
 * names), and the brand word "Live" stays untranslated in the buttons and
 * titles. Code identifiers (StageMode, liveMode…) and analytics screen names
 * are not copy and are not checked. The Regia ("Stage manager") and the
 * physical stage (rider, stage plot) keep their names.
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/lib/i18n/locales/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const ACADEMY = import.meta.glob(['/academy/content/**/*.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// The handbook (docs/handbook, en + it): its text names the UI in English.
const HANDBOOK = import.meta.glob(['/docs/handbook/**/*.html'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const CALL = /\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');

// The old names, in English and in the 5 translations. Hyphenated slugs
// ([[stage-mode]], live-mode-offline) are ids, not copy.
const OLD_NAMES =
  /(?<![-\w])(?:stage mode|live mode|modalità (?:palco|live|stage)|modo (?:escenario|en vivo|live|palco|ao vivo)|mode (?:scène|live)|bühnenmodus|live-modus)(?![-\w])/i;

const LIVE_STRINGS = ['Live', 'Open Live', 'Exit Live', 'Live: {title}', 'Live · {date}'];

describe('One name for the mode: Live', () => {
  it('no t() string in the app names it "Stage mode" or "live mode"', () => {
    const hits: string[] = [];
    for (const [file, text] of Object.entries(SOURCES)) {
      for (const m of text.matchAll(CALL)) {
        const key = unescape(m[1] ?? m[2]);
        if (OLD_NAMES.test(key)) hits.push(`${file}: ${key}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('no dictionary key or translation uses an old name', () => {
    const hits: string[] = [];
    for (const [lang, dict] of Object.entries(DICTIONARIES)) {
      for (const [key, value] of Object.entries(dict)) {
        if (OLD_NAMES.test(key) || OLD_NAMES.test(String(value))) hits.push(`${lang}: ${key} → ${value}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('the brand word "Live" stays untranslated in the buttons and titles', () => {
    for (const [lang, dict] of Object.entries(DICTIONARIES)) {
      for (const key of LIVE_STRINGS) {
        expect(dict[key], `${lang}: ${key}`).toBeDefined();
        expect(dict[key], `${lang}: ${key}`).toContain('Live');
      }
      expect(dict['Live'], lang).toBe('Live');
    }
  });

  it('What’s new says Live too: the brand word in every language, and Live (not Stage) is what opens', async () => {
    const { WHATS_NEW_STRINGS } = await import('@/lib/i18n/locales/whatsNew');
    for (const [lang, dict] of Object.entries(WHATS_NEW_STRINGS)) {
      if (dict['The new Live']) expect(dict['The new Live'], lang).toContain('Live');
    }
    const source = SOURCES['/src/lib/whatsNew.ts'] ?? '';
    expect(source).not.toMatch(/\bopens? Stage\b(?! (?:manager|plot))/);
  });

  it('the Academy (6 languages) and the handbook (en, it) say Live too', () => {
    expect(Object.keys(HANDBOOK).length).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const [file, text] of Object.entries({ ...ACADEMY, ...HANDBOOK })) {
      text.split('\n').forEach((line, i) => {
        if (OLD_NAMES.test(line)) hits.push(`${file}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
