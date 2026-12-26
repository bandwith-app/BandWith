/**
 * What a button is called holds what is read on it, in that order (WCAG 2.5.3): someone who says
 * "3 Gigs" or "Gear & inventory 2 in repair" to the phone gets that button. axe caught both on Home.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { NumbersLine } from '../NumbersLine';
import { BandTools } from '../BandTools';
import { Music } from '@/app/components/icons';

// As axe compares them: no punctuation, one space, any case.
const said = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
// What is read, the parts apart (textContent glues them).
const read = (el: Element) => {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walk.nextNode()) parts.push(walk.currentNode.textContent ?? '');
  return said(parts.join(' '));
};
const named = () => [...document.querySelectorAll('button[aria-label]')];

describe('Home: a button’s name holds its words', () => {
  it('the numbers', () => {
    render(<NumbersLine title="Numbers" numbers={[{ key: 'gigs', value: 3, label: 'Gigs', name: 'Confirmed gigs', tone: 'gig', onOpen: () => {} }]} />);
    for (const b of named()) expect(said(b.getAttribute('aria-label')!)).toContain(read(b));
    expect(named()).toHaveLength(1);
    // axe reads the text as it is in the page: the two parts have a space between them there too.
    expect(said(named()[0].textContent!)).toBe('3 gigs');
  });
  it('a band tool that needs attention', () => {
    render(<BandTools title="Band tools" compact canSetUp tools={[{ key: 'inv', label: 'Gear & inventory', icon: Music, onOpen: () => {}, state: 'filled', line: '16 items · 2 in repair', attention: '2 in repair' }]} />);
    const tile = named().find((b) => b.getAttribute('aria-label')!.startsWith('Gear'))!;
    expect(said(tile.getAttribute('aria-label')!)).toContain(read(tile));
    expect(said(tile.getAttribute('aria-label')!)).toContain(said(tile.textContent!));
  });
});
