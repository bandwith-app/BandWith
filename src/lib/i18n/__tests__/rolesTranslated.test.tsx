import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { instrumentText } from '@/lib/instruments';
import { INSTRUMENTS } from '@/lib/instrumentChoices';
import { memberRoleLabel } from '@/app/components/event/parts';
import { loadLocale, setLocalePref, t, type Locale } from '@/lib/i18n';

/**
 * What a musician plays is said in the reader's language wherever it is shown: the store pictures had
 * "Drums" and "Keys" under every name on the Italian and German Money page. What someone typed by hand
 * stays as typed.
 */
const LANGS: Locale[] = ['it', 'de', 'es', 'fr', 'pt'];
const DRUMS: Record<string, string> = { it: 'Batteria', de: 'Schlagzeug', es: 'Batería', fr: 'Batterie', pt: 'Bateria' };

afterAll(() => setLocalePref('en'));

describe.each(LANGS)('instruments and roles in %s', (lang) => {
  beforeAll(async () => {
    await loadLocale(lang);
    setLocalePref(lang);
  });

  it('a lineup row says the instrument in this language, the leader too', () => {
    expect(memberRoleLabel('Drums', t)).toBe(DRUMS[lang]);
    expect(memberRoleLabel('Drums · Band leader', t)).toMatch(new RegExp(`^${DRUMS[lang]} · (Leader|Bandleader|Líder)$`));
    expect(memberRoleLabel('Musician', t)).not.toBe('Musician');
  });

  it('every instrument the app offers has a word here', () => {
    for (const i of INSTRUMENTS) {
      if (i.id === 'other') continue;
      expect(instrumentText(i.id), i.id).toBe(t(i.label));
      expect(instrumentText(i.label), i.label).toBe(t(i.label));
    }
  });

  it('what someone typed stays as typed', () => {
    for (const typed of ['Theremin', 'Lead vocals', 'Trumpet 3', 'Fagott']) expect(memberRoleLabel(typed, t)).toBe(typed);
  });
});

describe('no screen shows a role as it is stored', () => {
  const files = import.meta.glob(['/src/app/**/*.tsx', '!**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  // Read as text between tags, in a list joined with dots, or given to a sentence.
  const RAW = [
    />\s*\{(?:\w+\??\.)+(?:role|instrument)\}\s*</,
    /\{ role: (?:\w+\??\.)*role \}\)/,
    /\$\{(?:\w+\??\.)+(?:role|instrument)\}/,
    /\[\w+\.name, \w+\.(?:role|instrument)\]\.filter/,
  ];
  // Keys and stored values, never read by anyone.
  const INNER = /key=|:\$\{m\.role\}|\$\{r\.role/;

  it('goes through instrumentText or memberRoleLabel', () => {
    const found: string[] = [];
    for (const [file, text] of Object.entries(files)) {
      text.split('\n').forEach((line, i) => {
        if (!INNER.test(line) && RAW.some((r) => r.test(line))) found.push(`${file}:${i + 1} ${line.trim()}`);
      });
    }
    expect(found).toEqual([]);
  });
});
