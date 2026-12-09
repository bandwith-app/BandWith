/**
 * APK → Google Play (docs/plans/apk-to-play.md): the Academy tells Android
 * users to install BandWith from Google Play, in every language. The GitHub
 * APK is retired: no article explains installing or updating an APK file.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');
const FILES: Record<string, string> = {
  en: 'content/basics.ts',
  de: 'content/i18n/de/basics.ts',
  es: 'content/i18n/es/basics.ts',
  fr: 'content/i18n/fr/basics.ts',
  it: 'content/i18n/it/basics.ts',
  pt: 'content/i18n/pt/basics.ts',
};

/** The "android-app" article, up to the next article. */
const androidArticle = (src: string) => {
  const start = src.indexOf('id: "android-app"');
  expect(start, 'android-app article').toBeGreaterThan(0);
  const next = src.indexOf('\n    {\n      id: "', start);
  return src.slice(start, next > 0 ? next : undefined);
};

describe('Academy: Android comes from Google Play', () => {
  for (const [lang, file] of Object.entries(FILES)) {
    it(`${lang}: no APK, Google Play in "On Android"`, () => {
      const src = readFileSync(path.join(ROOT, file), 'utf8');
      expect(src).not.toMatch(/\bAPK\b/i);
      expect(src).not.toContain('BandWith.apk');
      const article = androidArticle(src);
      expect(article).toContain('Google Play');
      // The way off the old copy: open it once, it leads to Play, then remove it.
      expect(article).toMatch(/\*\*Google Play\*\*/);
    });
  }
});
