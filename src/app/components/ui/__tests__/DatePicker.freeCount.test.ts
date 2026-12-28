/** Walk 2-L5: at 200% on a 360 phone the free counts under the days ran together ("0/50/53/5"). */
import { expect, it } from 'vitest';

it('the count under a day keeps its drawn size with the phone’s text enlarged', async () => {
  const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
  const css = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/large-text.css`, 'utf8');
  expect(css).toMatch(/\.bw-large-text \.bw-heat-cell \.bw-heat-count \{\s*font-size: calc\(12px \/ var\(--bw-text-scale\)\);/);
});
