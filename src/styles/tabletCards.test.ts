import { expect, it } from 'vitest';

const NODE_FS: string = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, enc: 'utf8') => string };

/**
 * iPad on iOS 26 (seen 12-26, on 26.5): in a card as tall as its content, `flex-1` (basis 0%) counted as zero.
 * The steps to silence calls were a title and a button, 28 px of the 399 between them. jsdom has no layout:
 * the rule is checked here, the look on an iPad simulator.
 */
it('a tablet card is as tall as what scrolls in it, on iOS 26 too', () => {
  const css = readFileSync('src/styles/tablet.css', 'utf8');
  expect(css).toMatch(/\[data-bw-wide\] \.bw-sheet\[role="dialog"\] > \.flex-1,\s*\[data-bw-wide\] \.bw-sheet-card > \.flex-1 \{\s*flex-basis: auto !important;/);
});
