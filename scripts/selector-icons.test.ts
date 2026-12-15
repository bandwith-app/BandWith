import { readFileSync, readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

// A Selector's children go inside its truncating label span, where an svg icon
// (display:block) breaks onto a line of its own (the Contract / Rider chips, 12-14).
// Icons go through the `icon` prop.
/** Children that are text in the label, not icons. */
const TEXT_LIKE = new Set(['ChordToken', 'BandDot']);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

describe('Selector icons', () => {
  it('no chip passes its icon as a child', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { if (name !== '__tests__') walk(p); continue; }
        if (!p.endsWith('.tsx')) continue;
        const src = readFileSync(p, 'utf8');
        // Every component or svg element among a chip's children (first, after the text,
        // or behind a condition), except the text-like ones that belong in the label.
        const chip = /<Selector\b(?:=>|[^>])*?>([\s\S]*?)<\/Selector>/g;
        let m: RegExpExecArray | null;
        while ((m = chip.exec(src))) {
          for (const [, tag] of m[1].matchAll(/<([A-Z]\w*|svg|img)\b/g)) {
            if (!TEXT_LIKE.has(tag)) offenders.push(`${p.slice(SRC.length + 1)}: <${tag}>`);
          }
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
