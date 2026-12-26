import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GLYPHS } from '../src/ui/dotText';
import TOPS from '../src/content/tops.json';

const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

/** The site draws the app: a dotted zero and a quote look the same in both. */
describe('the look of the app 2.0 on the site', () => {
  it('a dotted zero is the app’s: plain, so 30 never reads as 38', () => {
    const app = read('src/app/components/bw/DotText.tsx').match(/'0': '([^']+)'/)?.[1];
    expect(GLYPHS['0']).toBe(app);
    expect(GLYPHS['0']).toBe('01110/10001/10001/10001/10001/10001/01110');
  });

  it('a quote is the app’s slate gray, and no brown or orange is left', () => {
    const app = read('src/styles/theme.css').match(/--accent-quote:\s*(#[0-9a-f]{6})/i)?.[1].toLowerCase();
    expect(read('site/src/styles/base.css')).toContain(`--quote: ${app};`);
    const all = ['site/src/styles/base.css', 'site/src/styles/fhero.css'].map(read).join('') + JSON.stringify(TOPS);
    expect(all.toLowerCase()).not.toMatch(/#(9a8878|ffb020|ffb547)/);
  });
});
