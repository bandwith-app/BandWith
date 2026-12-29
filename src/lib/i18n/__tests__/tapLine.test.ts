// Tenth walk E6: the marking button stayed "Tap" in Italian and German.
import { describe, it, expect } from 'vitest';
import de from '../locales/de';
import it_ from '../locales/it';

describe('the button that marks a line', () => {
  it('speaks Italian and German', () => {
    expect(it_['Tap|line']).toBe('Tocca');
    expect(de['Tap|line']).toBe('Tippen');
  });
});
