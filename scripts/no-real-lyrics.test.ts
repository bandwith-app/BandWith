import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Lyrics in the demo, the e2e fixtures and the unit tests are made up, never a
 * real song's words (owner, 12-14: titles of real covers are fine, their lyrics
 * are not). The list holds the opening words of the real lines that had crept
 * into fixtures, so they can't come back; new fixtures write invented lines.
 */
const REAL_OPENINGS = [
  /very superstitious/i,
  /do you remember the twenty/i,
  /concrete jungle/i,
  /some folks like to get away/i,
  /well,? sometimes i go out/i,
];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', '.results', '.report', 'ios', 'android']);

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) files(full, out);
    else if (/\.(ts|tsx|mjs|js|json|ya?ml)$/.test(name) && full !== fileURLToPath(import.meta.url)) out.push(full);
  }
  return out;
}

describe('fixtures and demo data use invented lyrics', () => {
  const scanned = [...files(path.join(ROOT, 'e2e')), ...files(path.join(ROOT, 'src')), ...files(path.join(ROOT, 'maestro'))];

  it('scans the e2e suite, the app’s tests and the demo', () => {
    expect(scanned.some((f) => f.endsWith(path.join('demo', 'seed.ts')))).toBe(true);
    expect(scanned.some((f) => f.includes(`${path.sep}e2e${path.sep}specs${path.sep}`))).toBe(true);
  });

  it('no real song’s lines', () => {
    const hits = scanned.flatMap((f) => {
      const text = readFileSync(f, 'utf8');
      return REAL_OPENINGS.filter((re) => re.test(text)).map((re) => `${path.relative(ROOT, f)}: ${re}`);
    });
    expect(hits).toEqual([]);
  });
});
