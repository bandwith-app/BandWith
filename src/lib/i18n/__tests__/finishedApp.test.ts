/**
 * App Review 2.1 / 2.2: the app never calls itself a test version, and never
 * shows a feature that is not there yet. No app string, dictionary key or
 * translation says "beta", "alpha" or "coming soon" (the microphones Beta 52,
 * 58, 87… are names, not t() strings).
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries } from '@/test/dictionaries';

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.{ts,tsx}', '!/src/lib/i18n/locales/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const CALL = /\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const UNFINISHED = /\bb[eê]ta\b|\balpha\b|\bcoming soon\b/i;

describe('The app is a finished product', () => {
  it('no t() string says beta, alpha or coming soon', () => {
    const keys = Object.entries(SOURCES).flatMap(([file, text]) => [...text.matchAll(CALL)].map((m) => [file, m[1] ?? m[2]] as const));
    expect(keys.length).toBeGreaterThan(1000);
    expect(keys.filter(([, key]) => UNFINISHED.test(key)).map(([file, key]) => `${file}: ${key}`)).toEqual([]);
  });

  it('no dictionary key or translation does either', async () => {
    const hits: string[] = [];
    for (const [lang, dict] of Object.entries(await loadAllDictionaries())) {
      for (const [key, value] of Object.entries(dict)) if (UNFINISHED.test(key) || UNFINISHED.test(String(value))) hits.push(`${lang}: ${key}`);
    }
    expect(hits).toEqual([]);
  });
});
