// Second walk C1: "I can't" on a repeating rehearsal asks once which dates, this one first.
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WhichDatesSheet } from '../WhichDatesSheet';
import { setLocalePref } from '@/lib/i18n';

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
afterEach(async () => { cleanup(); await setLocalePref('en'); });
const asked = { title: 'Weekly rehearsal', night: '2027-01-05' };

it('only this date first, in lime; all dates after it; closed, nothing is said', () => {
  const onPick = vi.fn();
  render(<WhichDatesSheet asked={asked} onPick={onPick} />);
  const [first, second] = within(screen.getByTestId('which-dates')).getAllByRole('button');
  expect([first.textContent, first.dataset.variant, second.textContent, second.dataset.variant]).toEqual(['Only Tue, Jan 5', 'primary', 'All dates', 'outline']);
  fireEvent.click(first);
  fireEvent.click(second);
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onPick.mock.calls.map((c) => c[0])).toEqual(['night', 'all', null]);
});

it('the date is in the person’s language', async () => {
  await setLocalePref('it');
  render(<WhichDatesSheet asked={asked} onPick={() => {}} />);
  expect(screen.getByTestId('which-dates').textContent).toBe('Solo mar 5 genTutte le date');
});
