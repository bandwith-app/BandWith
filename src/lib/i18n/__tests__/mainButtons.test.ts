import { beforeAll, describe, expect, it } from 'vitest';
import { handedLabels, mainButtons, spokenPairs } from '@/test/mainButtons';
import { loadAllDictionaries, TRANSLATED } from '@/test/dictionaries';

/**
 * 2.0: the main button of a page or a sheet is one or two large words, the verb a person would say. What it is
 * about goes in the line above it (BottomAction `about`), the whole sentence to screen readers (`spoken`).
 * A long one here: shorten it, or add it to KEPT with why it can't be.
 */
const LONGEST = 22;

const KEPT: Record<string, string> = {
  'Delete anyway': 'deletes: the words say what',
  'Delete for everyone': 'deletes: the words say for whom',
  'End residency': 'can’t be undone: the words say what ends',
  'Revert to quote': 'takes the gig off the musicians’ calendars: the words say what it becomes',
  'Stop and leave': 'stops the whole band: the words say both',
  'Mark as signed': 'says the same as "Mark as sent" and "Mark as paid"',
  'Mark all as sent': 'for every musician, beside each one’s own "Mark as sent"',
  'Take the lead': 'the name of the thing, the same everywhere in Live',
  'Yes, still to collect': 'one of two answers about money: each says itself in full',
  'Save and open': 'one of two answers, beside "Open without them": it saves, and then opens Live',
  'Only this date': 'one of the answers to "which dates?"',
  'Only {date}': 'the same, about one date: it says which',
  'I can make it': 'an answer, as a person says it',
  'Invite the band': 'one link for everyone: “Invite” alone reads as one person, which is the row inside',
  'Save draft': 'two words; French has no shorter one',
  '{price} a year · save {pct}%': 'takes money: the price stays on it',
  'New rider': 'two words; a rider is a "fiche technique" in French',
};

const SOURCES = import.meta.glob<string>(['/src/app/**/*.tsx', '!/src/app/**/__tests__/**'], { query: '?raw', import: 'default', eager: true });

describe('the main buttons are one or two words, in six languages', () => {
  let words: Awaited<ReturnType<typeof loadAllDictionaries>>;
  beforeAll(async () => {
    words = await loadAllDictionaries();
  });

  it('none is a sentence, has a name in it, or is long in another language', () => {
    const long: string[] = [];
    for (const [file, source] of Object.entries(SOURCES)) {
      for (const { line, labels } of [...mainButtons(source), ...handedLabels(source)])
        for (const key of labels) {
          const en = key.split('|')[0];
          if (en in KEPT) continue;
          const over = TRANSLATED.map((l) => words[l][key] ?? words[l][en] ?? '').filter((w) => w.length > LONGEST);
          if (en.includes('{') || (en.split(/\s+/).length > 2 && en.length > 12) || over.length) long.push(`${file}:${line} "${en}" ${over.join(' / ')}`);
        }
    }
    expect(long).toEqual([]);
  });

  it('every one kept long is still a button', () => {
    const all = new Set(Object.values(SOURCES).flatMap((s) => [...mainButtons(s), ...handedLabels(s)].flatMap((b) => b.labels.map((k) => k.split('|')[0]))));
    expect(Object.keys(KEPT).filter((k) => !all.has(k))).toEqual([]);
  });

  // "Speichern: Änderungen sichern": two verbs for one action, where English says "Save changes" on "Save".
  it('what a screen reader hears has the words that are seen, in every language as in English', () => {
    const small = (w: string) => w.toLocaleLowerCase();
    // Articles and the like change with the sentence; the order too ("Link mit der Location teilen").
    const inIt = (seen: string, spoken: string) => {
      const said = new Set(small(spoken).match(/[\p{L}\p{N}]+/gu));
      return (small(seen).match(/[\p{L}\p{N}]{3,}/gu) ?? []).every((w) => said.has(w));
    };
    const other: string[] = [];
    for (const [file, source] of Object.entries(SOURCES))
      for (const { line, seen, spoken } of spokenPairs(source))
        for (const a of seen)
          for (const b of spoken) {
            const [ea, eb] = [a, b].map((k) => k.split('|')[0]);
            if (!small(eb).includes(small(ea))) continue;
            for (const l of TRANSLATED) {
              const [ta, tb] = [words[l][a] ?? words[l][ea], words[l][b] ?? words[l][eb]];
              if (ta && tb && !inIt(ta, tb)) other.push(`${file}:${line} ${l} "${ta}" / "${tb}"`);
            }
          }
    expect(other).toEqual([]);
  });
});
