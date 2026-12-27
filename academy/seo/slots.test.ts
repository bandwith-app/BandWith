/**
 * App labels keep their {placeholder}. A reader sees a word in its place, in
 * their language, and never the braces: every placeholder the guide uses has
 * its word in content/slots.json, in every language.
 */
import { describe, expect, it } from 'vitest';
import SLOTS from '../content/slots.json';
import { ALL_AREAS, SWITCHED } from '../content/source';
import de from '../content/i18n/de';
import es from '../content/i18n/es';
import fr from '../content/i18n/fr';
import it_ from '../content/i18n/it';
import pt from '../content/i18n/pt';
import { inline, plain, type Ctx } from './render';

const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
const GUIDES: Record<(typeof LANGS)[number], unknown> = { en: [ALL_AREAS, SWITCHED], it: it_, es, fr, de, pt };
const words = SLOTS as Record<string, Record<string, string>>;

/** Every text of a language's guide; what is between backticks is typed, not read as a slot. */
const texts = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => texts(x, out));
  else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => k !== 'how' && texts(x, out));
  return out;
};
const slotsIn = (s: string) => [...s.replace(/`[^`]*`/g, '').matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]);

describe('placeholders in the guide', () => {
  it('each word is there in every language', () => {
    for (const [slot, by] of Object.entries(words)) for (const l of LANGS) expect(by[l], `${slot} in ${l}`).toBeTruthy();
  });

  it.each(LANGS)('every placeholder of the %s guide has its word', (lang) => {
    const used = new Set(texts(GUIDES[lang]).flatMap(slotsIn));
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter((s) => !words[s])).toEqual([]);
  });

  it('is read in the language of the page, without braces', () => {
    const ctx = { lang: 'it', titles: new Map(), articlePath: () => '' } as Ctx;
    expect(inline('**Azioni per {name}**', ctx)).toBe('<strong class="ui">Azioni per <span class="ph">nome</span></strong>');
    expect(plain('Dice **Fatto {done} di {total}**', new Map(), 'it')).toBe('Dice Fatto 3 di 5');
  });
});
