/**
 * A short day is written one way: "Tue, Sep 1", "mar. 1 sept", "ter., 1 de set" (dateName in src/lib/i18n, dayIn in
 * src/lib/dayName; the server's bw_i18n_short_date, 341). Written straight with Intl it ends with a dot in four languages,
 * and the same day read "ter., 1 de set." on one page and "ter 1 set" in the notice.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? (f.name === '__tests__' ? [] : files(join(dir, f.name))) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(dir, f.name)] : []);

/** The options of each day written straight with Intl. */
const straight = (src: string) =>
  [...src.matchAll(/(?:toLocaleDateString|DateTimeFormat)\(([^{}()]*(?:\([^()]*\))?[^{}()]*),\s*(\{[^{}]*\})/g)]
    .filter(([, tag, opts]) => /month: 'short'/.test(opts) && !/year:|hour|timeZone: tz|clockOpts/.test(opts) && !/'en-/.test(tag))
    .map(([all]) => all.replace(/\s+/g, ' '));

describe('one way to write a day', () => {
  it('sees one written straight', () => {
    expect(straight("d.toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' })")).toHaveLength(1);
    expect(straight("new Intl.DateTimeFormat(lang, {\n day: 'numeric',\n month: 'short' }).format(d)")).toHaveLength(1);
    expect(straight("dateName(d, { month: 'short', day: 'numeric' })")).toEqual([]);
  });

  it('nowhere in the app', () => {
    const found = files(join(ROOT, 'src')).flatMap((f) => straight(readFileSync(f, 'utf8')).map((x) => `${relative(ROOT, f)}: ${x}`));
    expect(found, 'use dateName(day, options)').toEqual([]);
  });
});
