/**
 * Dec 25, two phones: the frame lighting a setlist's name ran over its
 * "4 songs · 7 min" line. The line is 4 px (gap-1) above the name.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles/spotlight.css', 'utf8');
const px = (selector: string, prop: string) => {
  const at = css.indexOf(`\n${selector} {`);
  const rule = at < 0 ? '' : css.slice(at, css.indexOf('}', at));
  return Number(rule.match(new RegExp(`${prop}:\\s*(-?\\d+)`))?.[1] ?? NaN);
};

describe('a lit page name', () => {
  it('keeps its frame inside the 4 px above it', () => {
    const width = px('[data-spotlight]', 'outline');
    const offset = px('h1[data-spotlight][data-spot-around]', 'outline-offset');
    expect(width + offset).toBeLessThanOrEqual(4);
  });
});
