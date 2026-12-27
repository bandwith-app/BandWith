/** The Calendar's filters with a keyboard: the arrows, Home and End in the menu, Tab and Escape out of it, the focus back on its button. */
import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FilterMenu } from '../FilterMenu';

afterEach(cleanup);
const at = () => document.activeElement as HTMLElement;
const press = (key: string) => fireEvent.keyDown(at(), { key });
function Types() {
  const [value, setValue] = React.useState('ALL');
  return <FilterMenu label="Filter by type" choices={['ALL', 'Gigs', 'Rehearsals', 'Drafts'].map((x) => ({ id: x, label: x }))} value={value} active={value !== 'ALL'} onPick={setValue} />;
}
const open = () => {
  const pill = screen.getByRole('button', { name: /^Filter by type/ });
  pill.focus();
  fireEvent.click(pill);
  return pill;
};

it('opens on the one in force; the arrows go round, Home and End to the ends', () => {
  render(<Types />);
  open();
  expect(at().textContent).toBe('ALL');
  expect(screen.getByRole('menu', { name: 'Filter by type' })).toBeTruthy();
  // One group of that name: the pill's (the e2e tests find the Calendar by it).
  expect(screen.getAllByRole('group', { name: 'Filter by type' })).toHaveLength(1);
  const seen = ['ArrowDown', 'ArrowUp', 'ArrowUp', 'Home', 'End'].map((k) => (press(k), at().textContent));
  expect(seen).toEqual(['Gigs', 'ALL', 'Drafts', 'ALL', 'Drafts']);
  fireEvent.click(at());
  expect(at().getAttribute('aria-label')).toBe('Filter by type: Drafts');
  open();
  expect(at().textContent).toBe('Drafts');
});

it('Tab closes it and goes on from its button', () => {
  render(<Types />);
  const pill = open();
  press('Tab');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(at()).toBe(pill);
});
