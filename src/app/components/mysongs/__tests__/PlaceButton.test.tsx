/** Whose songs, on two columns: one button that says it and opens the choices, where chips would cost a row of the list. */
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PlaceButton } from '../BandPicker';
import type { RepertoirePlace } from '../RepertoirePlaces';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
afterEach(cleanup);

const LONG = 'The Hudson River Rhythm and Blues Orchestra';
const places = { place: 'band', band: { id: 'b1', name: LONG }, bands: [{ id: 'b1', name: LONG }, { id: 'b2', name: 'Velvet Static' }], canAll: true } as unknown as RepertoirePlace;

it('says whose they are, whole, and opens every choice with the one shown marked', () => {
  const onPick = vi.fn();
  render(<PlaceButton places={places} onPick={onPick} />);
  const button = screen.getByRole('button', { name: `Whose songs, ${LONG}` });
  expect(button.textContent).toBe(LONG);
  expect(button.querySelector('.truncate')).toBeNull();
  expect(button.className).toContain('min-h-11');
  fireEvent.click(button);
  const sheet = within(screen.getByTestId('place-sheet'));
  expect(sheet.getAllByRole('button')).toHaveLength(4);
  expect(sheet.getByRole('button', { current: true }).textContent).toContain(LONG);
  fireEvent.click(sheet.getByText('My songs'));
  expect(onPick).toHaveBeenLastCalledWith('mine');
});

it('a band is picked by its id; the one shown already only closes', () => {
  const onPick = vi.fn();
  render(<PlaceButton places={places} onPick={onPick} />);
  const open = () => fireEvent.click(screen.getByTestId('place-button'));
  open();
  fireEvent.click(within(screen.getByTestId('place-sheet')).getByRole('button', { current: true }));
  expect(onPick).not.toHaveBeenCalled();
  open();
  fireEvent.click(within(screen.getByTestId('place-sheet')).getByText('Velvet Static'));
  expect(onPick).toHaveBeenLastCalledWith('band', 'b2');
});
