// @vitest-environment jsdom
/** The sub's gig page kept its big date and title pinned: a third of a phone (walk 12-30, C3). */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PaneBack, PaneHead } from '../PaneHead';

afterEach(cleanup);

const head = () => document.querySelector<HTMLElement>('[data-pane-head]')!;

describe('a head that collapses, on a page over its list', () => {
  it('only the row with Back stays; the name is not pinned with it', () => {
    render(<PaneBack.Provider value={() => {}}><PaneHead title="Pier Night" collapses stacks leading={<span>19</span>} /></PaneBack.Provider>);
    expect(head().className).toBe('contents');
    const row = head().firstElementChild!;
    expect(row.className).toContain('sticky');
    expect(row.querySelector('h1')).toBeNull();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  });

  it('beside its list (no Back) it stays whole, as every other head', () => {
    render(<PaneHead title="Pier Night" collapses />);
    expect(head().className).toContain('sticky');
    expect(head().querySelector('h1')).toBeTruthy();
  });
});
