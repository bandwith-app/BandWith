/**
 * The guide's examples live in the US demo world (owner rule of 11-21 and
 * 11-30): the English articles, the English handbook and the capture recipes
 * name real-sounding New York area clients, never a placeholder ("Client A"),
 * and read times on the 12-hour clock, as the app does in English (U1.8).
 * The captures themselves come from the demo seed, guarded by
 * src/lib/demo/__tests__/demoSeedUs.test.ts.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(p, 'utf8');
const ENGLISH = [
  ...readdirSync(path.join(ROOT, 'content')).filter((f) => f.endsWith('.ts')).map((f) => path.join(ROOT, 'content', f)),
  ...readdirSync(path.resolve(ROOT, '../docs/handbook/en')).filter((f) => f.endsWith('.html')).map((f) => path.resolve(ROOT, '../docs/handbook/en', f)),
  path.join(ROOT, 'scripts/capture.mjs'),
];
const PLACEHOLDER = /\bClient [A-Z]\b|\bCliente [A-Z]\b|client\.[a-z]@/;
/** A 24-hour time of day ("19:00", "21:00–02:00"); the demo clock 9:41 is written 9:41. */
// No lookbehind (old Safari, see noRegexLookbehind.test.ts): the character before the hour is matched instead.
const CLOCK_24 = /(?:^|[^\d:.])(?:[01]\d|2[0-3]):[0-5]\d(?!\s*(?:AM|PM))(?![\d:])/;

describe('Academy examples: US demo world', () => {
  it('no placeholder client in any language, the handbook or the capture recipes', () => {
    const files = [...ENGLISH, ...readdirSync(path.join(ROOT, 'content/i18n')).flatMap((l) => readdirSync(path.join(ROOT, 'content/i18n', l)).map((f) => path.join(ROOT, 'content/i18n', l, f)))];
    const hits = files.flatMap((f) => (PLACEHOLDER.test(read(f)) ? [`${path.relative(ROOT, f)}: ${read(f).match(PLACEHOLDER)![0]}`] : []));
    expect(hits).toEqual([]);
  });

  it('English text reads the 12-hour clock', () => {
    const prose = ENGLISH.filter((f) => !f.endsWith('.mjs') && !f.endsWith('shotFiles.ts') && !f.endsWith('switches.ts'));
    const hits = prose.flatMap((f) =>
      read(f).split('\n').filter((l) => CLOCK_24.test(l) && !/^\s*(\/\/|\*|import )/.test(l)).map((l) => `${path.relative(ROOT, f)}: ${l.trim().slice(0, 80)}`),
    );
    expect(hits).toEqual([]);
  });
});
