// The sub's page has no React: a key reads there as in the app and on paper.
import { expect, it } from 'vitest';
import page from '../../deputy.ts?raw';
import { accidentalNodes } from '../accidentalNodes';

it('draws the flat and the sharp, and says them', () => {
  const p = document.createElement('p');
  p.append(...accidentalNodes('The Hollow Pines · E♭m · 92 BPM'));
  expect(p.textContent).toBe('The Hollow Pines · E♭m · 92 BPM');
  expect(p.querySelectorAll('[data-acc-glyph="flat"]')).toHaveLength(1);
  expect(accidentalNodes('C')).toHaveLength(1);
});

it('the songs of a sub’s gig are written with it', () => {
  // The key is said as in the app (playedKey), and both its places draw the signs: played as written, and moved.
  expect(page).toContain('playedKey(song, S)');
  expect(page.match(/\.\.\.accidentalNodes\(key\.key\)/g)).toHaveLength(2);
  expect(page).toContain("import './styles/accidentals.css'");
});
