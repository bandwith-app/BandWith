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

/** What is between the brackets that open at `i`. */
const inside = (src: string, i: number) => {
  let depth = 0;
  for (let k = i; k < src.length; k++) {
    if ('([{'.includes(src[k])) depth++;
    else if (')]}'.includes(src[k]) && --depth === 0) return src.slice(i + 1, k);
  }
  return src.slice(i + 1);
};

/** Each day with a short month written straight with Intl, or with options the reader can't see. English texts (a notice the server rewrites) apart. */
const straight = (src: string) =>
  [...src.matchAll(/(?:toLocaleDateString|toLocaleString|DateTimeFormat)\(/g)]
    .map((m) => ({ call: m[0], args: inside(src, m.index! + m[0].length - 1) }))
    .filter(({ call, args }) => !/^\s*'en-/.test(args) && (/month:\s*['"]short/.test(args) || (call !== 'toLocaleString(' && /,\s*\w+\s*$/.test(args) && !/\}\s*,\s*\w+\s*$/.test(args))))
    .map(({ call, args }) => `${call}${args})`.replace(/\s+/g, ' '));

/** The one place that writes it, and the dates looked for in a contract's text, however they were written. */
const OWN = new Set(['src/lib/dayName.ts', 'src/lib/contractForm.ts']);

describe('one way to write a day', () => {
  it('sees one written straight', () => {
    expect(straight("d.toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' })")).toHaveLength(1);
    expect(straight("new Intl.DateTimeFormat(lang, {\n day: 'numeric',\n month: 'short' }).format(d)")).toHaveLength(1);
    // With the year, when only sometimes, with the hour, or with options from elsewhere.
    expect(straight("d.toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric', ...(short && a.slice(0, 4) === b ? {} : { year: 'numeric' as const }) })")).toHaveLength(1);
    expect(straight("d.toLocaleDateString(tag, { day: 'numeric', month: 'short', year: 'numeric' })")).toHaveLength(1);
    expect(straight("d.toLocaleString(tag, { day: 'numeric', month: 'short', hour: 'numeric' })")).toHaveLength(1);
    expect(straight('d.toLocaleDateString(intlLocale(lang), o)')).toHaveLength(1);
    expect(straight("dateName(d, { month: 'short', day: 'numeric' })")).toEqual([]);
    expect(straight("d.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' })")).toEqual([]);
  });

  it('nowhere in the app', () => {
    const found = files(join(ROOT, 'src')).filter((f) => !OWN.has(relative(ROOT, f))).flatMap((f) => straight(readFileSync(f, 'utf8')).map((x) => `${relative(ROOT, f)}: ${x}`));
    expect(found, 'use dateName(day, options)').toEqual([]);
  });
});
