/**
 * The Academy ships ONE stylesheet: academy/scripts/prerender.mjs links the
 * only .css in dist/academy/assets into every static page, and stops the
 * build if there are two. The guide loads App lazily, so a stylesheet that
 * only a lazily loaded module imports (an app component the guide reuses,
 * e.g. MusicSymbol → Accidentals → accidentals.css) becomes a second file.
 * Every stylesheet reachable from the guide's code is imported by its entry
 * (academy/src/main.tsx), so Vite puts it in the one entry stylesheet.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const ROOT = process.cwd();
const IMPORT = /(?:^|\n)\s*import\s+(?:[^'"\n;]*?\sfrom\s+)?['"]([^'"]+)['"]/g;
const DYNAMIC = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

const resolve = (from: string, spec: string): string | null => {
  let base: string;
  if (spec.startsWith('@/')) base = path.join(ROOT, 'src', spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null; // a package
  for (const ext of ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx']) {
    const f = base + ext;
    if (existsSync(f) && !f.endsWith('/') && (ext !== '' || /\.\w+$/.test(f))) return f;
  }
  return null;
};

/** Stylesheets imported anywhere in the module graph from `entry`. */
const stylesheets = (entry: string) => {
  const seen = new Set<string>();
  const css = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (file.endsWith('.css')) {
      css.add(path.relative(ROOT, file));
      return;
    }
    if (!/\.(tsx?|m?js)$/.test(file)) return;
    const text = readFileSync(file, 'utf8');
    for (const m of [...text.matchAll(IMPORT), ...text.matchAll(DYNAMIC)]) {
      const next = resolve(file, m[1]);
      if (next) walk(next);
    }
  };
  walk(entry);
  return css;
};

describe('Academy: one stylesheet for the static pages', () => {
  it('the entry imports every stylesheet the guide reaches', () => {
    const entry = path.join(ROOT, 'academy/src/main.tsx');
    const reached = stylesheets(entry);
    expect(reached.size).toBeGreaterThan(0);
    const direct = new Set(
      [...readFileSync(entry, 'utf8').matchAll(IMPORT)]
        .map((m) => resolve(entry, m[1]))
        .filter((f): f is string => !!f && f.endsWith('.css'))
        .map((f) => path.relative(ROOT, f)),
    );
    expect([...reached].filter((f) => !direct.has(f))).toEqual([]);
  });
});
