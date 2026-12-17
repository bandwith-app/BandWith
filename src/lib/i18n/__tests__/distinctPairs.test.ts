/**
 * Release 12-18: two different things on the same screen must not read the
 * same in a translation. German showed "Bereit für Live" both for the song
 * page's Live section ("Get ready for Live") and for its readiness check
 * ("Ready for Live"); French read "Enregistrer" for both "Save changes" and
 * "Save". Small words (articles, prepositions) don't count as a difference:
 * "Pronto per Live" and "Pronto per il Live" read as the same thing.
 */
import { describe, it, expect } from 'vitest';
import { loadAllDictionaries, TRANSLATED } from '@/test/dictionaries';

const DICTIONARIES = await loadAllDictionaries();

/** English keys shown together, each pair on one screen. */
const PAIRS: Array<[string, string, string]> = [
  ['Ready for Live', 'Get ready for Live', 'song page: the readiness check and the Live section'],
  ['Save', 'Save changes', 'edit sheets: saving a new item and saving edits'],
];

const gist = (s: string) =>
  s
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 3)
    .join(' ');

describe('translations keep different things different', () => {
  it.each(TRANSLATED)('%s', (lang) => {
    const dict = DICTIONARIES[lang] as Record<string, string>;
    const same: string[] = [];
    for (const [a, b, where] of PAIRS) {
      expect(dict[a], `${lang}: ${a}`).toBeTruthy();
      expect(dict[b], `${lang}: ${b}`).toBeTruthy();
      if (gist(dict[a]) === gist(dict[b])) same.push(`${where}: "${a}" and "${b}" both read "${dict[a]}" / "${dict[b]}"`);
    }
    expect(same).toEqual([]);
  });
});
