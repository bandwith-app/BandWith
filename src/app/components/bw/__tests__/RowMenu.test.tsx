// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RowMenu } from '../AnchoredMenu';

afterEach(cleanup);

describe('the "…" of a row, the same in every list', () => {
  it('opens its actions, runs one and closes', () => {
    const edit = vi.fn();
    render(<RowMenu label="Actions for Jonah" name="Jonah" actions={[{ label: 'Edit', icon: null, run: edit }, { label: 'Delete', icon: null, danger: true, run: vi.fn() }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Jonah' }));
    // The app's Options sheet, not a small menu by the finger.
    const sheet = screen.getByRole('dialog', { name: 'Options' });
    expect(sheet.textContent).toContain('Jonah');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(within(sheet).getAllByRole('button').map((i) => i.textContent).filter(Boolean)).toEqual(['Edit', 'Delete']);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(edit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Actions for Jonah' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('with nothing to do there is no button', () => {
    render(<RowMenu label="Actions for Jonah" name="Jonah" actions={[]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
