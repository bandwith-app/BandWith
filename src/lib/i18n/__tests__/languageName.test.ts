/** 4-V: "dieselbe Angebotsseite auf English". A language named in a sentence is named in the reader's own language. */
import { describe, expect, it } from 'vitest';
import { LANGUAGES, languageName } from '@/lib/i18n';

const NAMES = {
  en: ['English', 'Italian', 'Spanish', 'French', 'German', 'Portuguese'],
  it: ['inglese', 'italiano', 'spagnolo', 'francese', 'tedesco', 'portoghese'],
  es: ['inglés', 'italiano', 'español', 'francés', 'alemán', 'portugués'],
  fr: ['anglais', 'italien', 'espagnol', 'français', 'allemand', 'portugais'],
  de: ['Englisch', 'Italienisch', 'Spanisch', 'Französisch', 'Deutsch', 'Portugiesisch'],
  pt: ['inglês', 'italiano', 'espanhol', 'francês', 'alemão', 'português'],
} as const;
const SOURCES = import.meta.glob(['/src/app/**/*.{ts,tsx}', '/src/lib/**/*.{ts,tsx}', '!/src/**/*.test.*', '!/src/lib/i18n/locales/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('a language in a sentence', () => {
  it.each(Object.keys(NAMES) as (keyof typeof NAMES)[])('%s', (reader) => expect(LANGUAGES.map((l) => languageName(l.id, reader))).toEqual(NAMES[reader]));
  it('every text with {language} gets it from there', () => {
    const uses = Object.entries(SOURCES).flatMap(([file, src]) => [...src.matchAll(/\{language\}[^']*',\s*\{\s*language: ([\w]+)/g)].map((x) => `${file.split('/').pop()} ${x[1]}`));
    // The balance sheet keeps it in a constant of its own.
    expect(uses.sort()).toEqual(['BalanceRequestSheet.tsx langName', 'QuoteShareModal.tsx languageName', 'RemindClientSheet.tsx languageName', 'SettingsView.tsx languageName']);
    expect(SOURCES['/src/app/components/quotes/BalanceRequestSheet.tsx']).toContain('const langName = languageName(lang);');
  });
});
