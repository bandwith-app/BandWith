/** An action that takes a while: its row says so where it was tapped, once, and says why when it can't. */
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OptionsSheet } from '../Sheets';

afterEach(cleanup);
const button = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

it('works in its row, can’t be tapped twice or closed meanwhile, says why it couldn’t, and goes when done', async () => {
  const ends: ((why: string | null) => void)[] = [];
  const work = vi.fn(() => new Promise<string | null>((go) => ends.push(go)));
  const onClose = vi.fn();
  render(
    <OptionsSheet
      open
      onClose={onClose}
      actions={[
        { key: 'mine', label: 'Make my version', hint: 'Only you see it', icon: <i />, onSelect: () => {}, work, working: 'Making…' },
        { key: 'other', label: 'Files', onSelect: () => {} },
      ]}
    />,
  );
  const row = button(/^Make my version/);
  act(() => {
    row.click();
    row.click();
  });
  expect(work).toHaveBeenCalledTimes(1);
  expect([row.disabled, row.getAttribute('aria-busy'), row.textContent, button(/^Files/).disabled]).toEqual([true, 'true', 'Make my versionMaking…', true]);
  act(() => button(/^Close/).click());
  expect(onClose).not.toHaveBeenCalled();

  await act(async () => ends[0]('You’re offline. Try again when you have signal.'));
  expect(screen.getByRole('alert').textContent).toBe('You’re offline. Try again when you have signal.');
  expect([row.disabled, row.textContent]).toEqual([false, 'Make my versionOnly you see it']);
  expect(onClose).not.toHaveBeenCalled();

  act(() => row.click());
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => ends[1](null));
  expect(onClose).toHaveBeenCalledTimes(1);
});
