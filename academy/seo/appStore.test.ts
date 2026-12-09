/**
 * TestFlight → App Store: the Academy tells iPhone and iPad users to install
 * BandWith from the App Store, in every language, and tells people who tested
 * the beta what to do (install from the App Store, same account, TestFlight
 * can be deleted). No article sends anyone to TestFlight to get the app.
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

/** One article, up to the next article. */
const article = (src: string, id: string) => {
  const start = src.indexOf(`id: "${id}"`);
  expect(start, `${id} article`).toBeGreaterThan(0);
  const next = src.indexOf('\n    {\n      id: "', start);
  return src.slice(start, next > 0 ? next : undefined);
};

describe('Academy: iPhone and iPad come from the App Store', () => {
  for (const [lang, file] of Object.entries(FILES)) {
    it(`${lang}: the App Store in "On a phone" and "On an iPad or tablet", the way off the beta`, () => {
      const src = readFileSync(path.join(ROOT, file), 'utf8');
      expect(src).not.toContain('testflight.apple.com');
      const phone = article(src, 'iphone-and-android-phones');
      expect(phone).toMatch(/\*\*App Store\*\*/);
      expect(phone).toContain('bandwith.fun/get');
      // Android has its own article.
      expect(phone).toContain('[[android-app]]');
      // People who tested the beta: the only place TestFlight is named.
      expect(phone).toContain('TestFlight');
      expect(src.split('TestFlight').length - 1).toBe(phone.split('TestFlight').length - 1);
      expect(article(src, 'ipad-layout')).toMatch(/\*\*App Store\*\*/);
    });
  }
});
