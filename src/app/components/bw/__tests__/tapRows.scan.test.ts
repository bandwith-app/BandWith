import { describe, expect, it } from 'vitest';

/**
 * A small chip is 44 px to tap: 8 px over and under what is seen (28 px), 4 px on a 36 px one (Form.tsx).
 * Rows that wrap keep those areas apart, or a tap low on one chip picks the one under it.
 */
const FILES = import.meta.glob('/src/app/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** The px between the rows of a box's classes; null when they say none. */
const between = (cls: string) => {
  const of = (re: RegExp) => { const m = cls.match(re); return m ? Number(m[1]) * 4 : null; };
  return of(/(?:^|[\s'"`])gap-y-([\d.]+)/) ?? of(/(?:^|[\s'"`])gap-([\d.]+)/);
};

export function tightRows(file: string, src: string): string[] {
  const lines = src.split('\n');
  const indent = (l: string) => l.length - l.trimStart().length;
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (!/<\w+.*flex-wrap/.test(l) || /sheet-peek/.test(l)) return;
    const gap = between(l);
    if (gap === null) return;
    const inside: string[] = [];
    for (let n = i + 1; n < lines.length && (!lines[n].trim() || indent(lines[n]) > indent(l)); n += 1) inside.push(lines[n]);
    // Chips of a box inside this one are that box's, not this one's.
    const own: string[] = [];
    let skip = Infinity;
    for (const x of inside) {
      if (x.trim() && indent(x) <= skip) skip = Infinity;
      if (skip === Infinity) own.push(x);
      if (skip === Infinity && /className=.*\b(flex|grid)\b/.test(x) && !/<(Selector|PillButton)\b/.test(x)) skip = indent(x);
    }
    const tags = own.join('\n').match(/<(Selector|PillButton)\b[\s\S]*?(?=\n\s*<|>\s*$|$(?![\s\S]))/g) ?? [];
    const needs = tags.map((x) => (x.startsWith('<Selector') ? (/size="md"/.test(x) ? 8 : 16) : /size="sm"/.test(x) ? 8 : 0));
    const most = tags.length > 1 || /\.map\(/.test(own.join('\n')) ? Math.max(0, ...needs) : 0;
    if (gap < most) out.push(`${file}:${i + 1} has ${gap} px between its rows, its chips need ${most}`);
  });
  return out;
}

describe('rows of chips that wrap keep their tap areas apart', () => {
  it('sees a tight row and leaves a roomy one', () => {
    const row = (cls: string, size: string) => `<div className="flex flex-wrap ${cls}">\n  {all.map((c) => (\n    <Selector key={c} size="${size}" onClick={x}>\n      {c}\n    </Selector>\n  ))}\n</div>`;
    expect(tightRows('a', row('gap-1', 'sm'))).toHaveLength(1);
    expect(tightRows('a', row('gap-2', 'sm'))).toHaveLength(1);
    expect(tightRows('a', row('gap-x-2 gap-y-4', 'sm'))).toEqual([]);
    expect(tightRows('a', row('gap-1.5', 'md'))).toHaveLength(1);
    expect(tightRows('a', row('gap-2', 'md'))).toEqual([]);
  });

  it('nowhere in the app', () => {
    const bad = Object.entries(FILES)
      .filter(([f]) => !f.includes('__tests__'))
      .flatMap(([f, src]) => tightRows(f, src));
    expect(bad).toEqual([]);
  });
});
