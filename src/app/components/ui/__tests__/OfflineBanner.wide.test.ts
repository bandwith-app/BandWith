/** Walk 2-L2: on a tablet or computer the offline strip sat on the right part only, over the buttons of full-width pages. */
import { describe, expect, it } from 'vitest';

describe('the offline strip on a wide window', () => {
  it('keeps to the trailing page only on the iPhone Duo; elsewhere every page steps below it', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
    const css = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/duo-panes.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, sel, body]) => sel.includes('.bw-pane-trailing-bar') || (/\.bw-pane-(main|hub)\b/.test(sel) && /--safe-top\s*:/.test(body)))
      .flatMap(([, sel]) => sel.split(',').map((x) => x.trim()));
    expect(rules).toHaveLength(3);
    for (const sel of rules) expect(sel).toContain('[data-bw-two-pane]:not([data-bw-wide])');
  });
});
