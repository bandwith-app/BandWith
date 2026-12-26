import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SoloStart, SoloWays } from '../SoloStart';

describe('SoloStart: Home with no band and no dates', () => {
  it('has one main action, the first date; the other ways are quiet rows', () => {
    const go = { onAddDate: vi.fn(), onOpenMySongs: vi.fn(), onJoinBand: vi.fn(), onCreateBand: vi.fn() };
    render(<SoloStart {...go} />);
    const lime = screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary');
    expect(lime.map((b) => b.textContent)).toEqual(['Add your first date']);
    fireEvent.click(lime[0]);
    expect(go.onAddDate).toHaveBeenCalledTimes(1);
    for (const [name, fn] of [[/^My songs/, go.onOpenMySongs], [/^Join a band/, go.onJoinBand], [/^Create a band/, go.onCreateBand]] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });

  it('with dates of their own the ways are still there, and none of them is the main action', () => {
    const go = { onOpenMySongs: vi.fn(), onJoinBand: vi.fn(), onCreateBand: vi.fn() };
    render(<SoloWays {...go} />);
    expect(screen.getAllByRole('button').some((b) => b.getAttribute('data-variant') === 'primary')).toBe(false);
    for (const [name, fn] of [[/^My songs/, go.onOpenMySongs], [/^Join a band/, go.onJoinBand], [/^Create a band/, go.onCreateBand]] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });
});
