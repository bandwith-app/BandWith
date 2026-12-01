/**
 * English is American everywhere (owner rule 11-30, US-first): month first,
 * "Sun, Dec 6, 2026", on screen and in what the band sends. One place picks
 * the tag (intlLocale); no file asks for British English on its own.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { formatList, intlLocale, setLocalePref } from '@/lib/i18n';
import { longDate } from '@/lib/planText';
import { formatContractDate } from '@/lib/services/contracts';

type Fs = {
  readdirSync(p: string, o: { withFileTypes: true }): Array<{ name: string; isDirectory(): boolean }>;
  readFileSync(p: string, e: 'utf8'): string;
};
const NODE_FS = 'node:fs';
const fs = (await import(/* @vite-ignore */ NODE_FS)) as Fs;
const { process } = globalThis as unknown as { process: { cwd(): string } };
const ROOT = process.cwd();

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === '__tests__' || e.name === 'locales') return [];
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

afterEach(() => setLocalePref('en'));

describe('American English dates', () => {
  it('one tag for English, whatever the device says', () => {
    setLocalePref('en');
    expect(intlLocale()).toBe('en-US');
  });

  it('month first on screen and in documents', () => {
    setLocalePref('en');
    expect(longDate('2026-12-06T12:00:00')).toBe('December 6, 2026');
    expect(formatContractDate('2027-03-20')).toBe('Mar 20, 2027');
    expect(new Date(2026, 11, 6).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })).toBe('Sun, Dec 6, 2026');
  });

  it('lists take the serial comma', () => {
    setLocalePref('en');
    expect(formatList(['Bass', 'Drums', 'Keys'])).toBe('Bass, Drums, and Keys');
  });

  it('other languages keep their own order', () => {
    setLocalePref('it');
    expect(longDate('2026-12-06T12:00:00')).toBe('6 dicembre 2026');
  });

  it('no file asks for British English', () => {
    const hits = files(`${ROOT}/src`).flatMap((f) =>
      fs
        .readFileSync(f, 'utf8')
        .split('\n')
        .map((line, i) => (/['"]en-GB['"]/.test(line) ? `${f.slice(ROOT.length + 1)}:${i + 1}` : null))
        .filter((x): x is string => x !== null),
    );
    expect(hits).toEqual([]);
  });
});
