/**
 * In Laptop pose the desk covers Home: what Home has besides Your turn (the quotes and the money in
 * its numbers, coming dates, drafts, the tools) was out of reach.
 */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

vi.mock('../FoldSplit', () => ({ FoldSplit: ({ deck }: { deck: React.ReactNode }) => <section aria-label="Band desk">{deck}</section> }));

import { BandDeskMode } from '../modes/BandDeskMode';

afterEach(cleanup);

it('the deck shows the rest of Home under what needs doing', () => {
  render(<BandDeskMode nextGig={null} isAdmin turn={<p>Your turn</p>} rest={<button type="button">Repertoire</button>} />);
  const desk = within(screen.getByRole('region', { name: 'Band desk' }));
  expect(desk.getByText('Your turn')).toBeTruthy();
  expect(desk.getByRole('button', { name: 'Repertoire' })).toBeTruthy();
});
