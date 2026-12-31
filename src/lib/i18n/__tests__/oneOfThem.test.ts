import { describe, expect, it } from 'vitest';
import es from '../locales/es';
import fr from '../locales/fr';
import itDict from '../locales/it';

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.{ts,tsx}', '!/src/lib/i18n/locales/**', '!/src/lib/demo/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Words that change after "1". */
const NOUN = 'songs|sets|people|dates|items|tracks|files|bars|members|gigs|rehearsals|musicians|pages|days|changes|messages|parts|lines|setlists|sections|channels|inputs|bands|months|weeks|times';
const COUNTED = new RegExp(`\\{(?!name|date|key|venue)\\w+\\}\\s+(?:\\w+\\s)?(?:${NOUN})\\b`);
/** A singular chosen beside it: a test on 1, or the sentence written for one. */
const SINGULAR = /(===|!==)\s*1\b|[^=]>\s*1\b|<\s*2\b|>=\s*2\b|[?:]\s*t\(\s*['"]1 |t\(\s*['"](1|One|one) |plural\(/;

/** Counts that are never 1, with why. */
const NEVER_ONE = new Set([
  '{n} bars, the whole track.', // A file of one bar is no song.
  'The sections: {n} bars. The track: {total}. {left} left at the end.',
  '{bars} bars, the song plays {song}: this score doesn’t follow Play.', // A score of a whole song.
  'Score: {title}, {part}, {bars} bars',
  'Try Pro free for {days} days', // The trial's length.
  'Free for {days} days',
  'Last {days} days',
  'Your plan shows the last {days} days. Older history is on Pro.',
  'Everything in Free, plus unlimited client events, up to {admins} admins and {storage} GB of storage, and the click apart from the backing track.',
  'Pro on up to {bands} bands you run: unlimited client events, up to {admins} admins and {storage} GB of storage for each, and the click apart from the backing track.',
  'A song holds {max} pages. Take some out, or add fewer.',
  'Repeats {every}, {count} times in all', // A series is at least two.
  '{count} dates', // Named one by one up to three.
  '{count} rehearsals', // A series is at least two.
  'Tight for {count} people.', // One person is never cramped.
  'Expenses: {gigs} on gigs, {other} for the band.', // Amounts.
  '{amount} from gigs played in {year}', // An amount and a year.
]);

describe('a count that can be 1 has its singular', () => {
  it('no sentence says "1 songs"', () => {
    const found: string[] = [];
    for (const [file, text] of Object.entries(SOURCES))
      for (const m of text.matchAll(/\bt\(\s*(['"`])((?:(?!\1).)*?\{\w+\}(?:(?!\1).)*)\1/g)) {
        const key = m[2];
        if (!COUNTED.test(key) || NEVER_ONE.has(key)) continue;
        // Always 10 (the room kept for the longest words): never one.
        if (/^,\s*\{[^}]*\bn: 10\b/.test(text.slice(m.index + m[0].length))) continue;
        const around = text.slice(Math.max(0, m.index - 300), m.index) + text.slice(m.index + m[0].length, m.index + m[0].length + 220);
        if (!SINGULAR.test(around)) found.push(`${file}: ${key}`);
      }
    expect(found).toEqual([]);
  });

  it('"more" says it for one too: no plural beside the number', () => {
    for (const k of ['{count} more', '+{count} more', 'and {count} more']) {
      expect((itDict as Record<string, string>)[k]).not.toMatch(/altri|altre/);
      expect((fr as Record<string, string>)[k]).not.toMatch(/autres/);
    }
  });

  it('the button that marks a line says so where "Tap" is not the word', () => {
    expect((es as Record<string, string>)['Tap|line']).toBe('Toca');
    expect((fr as Record<string, string>)['Tap|line']).toBe('Touche');
  });
});
