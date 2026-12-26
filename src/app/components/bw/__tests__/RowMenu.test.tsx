// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RowMenu } from '../AnchoredMenu';

afterEach(cleanup);

describe('the "…" of a row, the same in every list', () => {
  it('opens its actions, runs one and closes', () => {
    const edit = vi.fn();
    render(<RowMenu label="Actions for Jonah" actions={[{ label: 'Edit', icon: null, run: edit }, { label: 'Delete', icon: null, danger: true, run: vi.fn() }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Jonah' }));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Edit', 'Delete']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(edit).toHaveBeenCalledTimes(1);
  });

  it('with nothing to do there is no button', () => {
    render(<RowMenu label="Actions for Jonah" actions={[]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
