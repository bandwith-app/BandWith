/**
 * A CSS variable nobody defines is dropped in silence: `color: var(--muted-foreground)` drew the day marked busy as
 * black as the others, `var(--background)` left the chosen brand color with no ring. Only a name written whole and
 * with no fallback is checked: `var(--accent-${kind})` and `var(--x, 0px)` are fine.
 */
import { describe, expect, it } from 'vitest';

const FS = 'node:fs';
const read = async () => {
  const fs = (await import(/* @vite-ignore */ FS)) as { readdirSync: (p: string, o?: { recursive: boolean }) => string[]; readFileSync: (p: string, enc: 'utf8') => string };
  const root = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  const files = [
    ...fs.readdirSync(root).filter((f) => f.endsWith('.html')),
    ...fs.readdirSync(`${root}/src`, { recursive: true }).filter((f) => /\.(css|tsx?)$/.test(f) && !/__tests__|\.test\./.test(f)).map((f) => `src/${f}`),
  ];
  return files.map((file) => ({ file, text: fs.readFileSync(`${root}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1') }));
};

describe('CSS variables', () => {
  it('each one used without a fallback is defined somewhere', async () => {
    const sources = await read();
    const defined = new Set(sources.flatMap(({ text }) => [...text.matchAll(/(--[\w-]+)(?=['"`]?\]?\s*(?:as \w+\]\s*)?:)|setProperty\(\s*['"`](--[\w-]+)/g)].map((m) => m[1] ?? m[2])));
    const missing = sources.flatMap(({ file, text }) => [...text.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].filter((m) => !defined.has(m[1])).map((m) => `${file}: ${m[1]}`));
    expect(sources.length).toBeGreaterThan(500);
    expect([...new Set(missing)]).toEqual([]);
  });
});
