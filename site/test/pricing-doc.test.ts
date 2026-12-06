/**
 * The public figures (owner's decision B, 2026-12-06): what /pricing/ shows
 * (FIGURES in content/pricing.ts) and the table in docs/plans/paid-plans.md
 * §0.8 are the same values, in both directions. Change one, change the other.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { FIGURES } from '../src/content/pricing';

const DOC = readFileSync(path.resolve(__dirname, '../../docs/plans/paid-plans.md'), 'utf8');

function flat(o: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') Object.assign(out, flat(v as Record<string, unknown>, key));
    else out[key] = String(v);
  }
  return out;
}

function docTable(): Record<string, string> {
  const start = DOC.indexOf('### 0.8 Public figures');
  expect(start, '§0.8 Public figures in docs/plans/paid-plans.md').toBeGreaterThan(-1);
  const section = DOC.slice(start, DOC.indexOf('\n#', start + 10));
  const rows: Record<string, string> = {};
  for (const m of section.matchAll(/^\|\s*`([^`]+)`\s*\|\s*([^|]+?)\s*\|\s*$/gm)) rows[m[1]] = m[2];
  return rows;
}

describe('pricing figures: site and plan doc agree', () => {
  it('every figure of the page is in the doc with the same value, and the doc has no other', () => {
    expect(docTable()).toEqual(flat(FIGURES));
  });

  it('the doc says where the figures live and which test keeps them equal', () => {
    expect(DOC).toMatch(/site\/src\/content\/pricing\.ts/);
    expect(DOC).toMatch(/site\/test\/pricing-doc\.test\.ts/);
  });
});
