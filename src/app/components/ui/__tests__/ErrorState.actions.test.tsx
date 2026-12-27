/**
 * 12-20 case 31: the page for a gig I was taken off offers more than OK:
 * "Message the admin" and "Remove notice", between Try again and Back.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { ErrorState } from '../ErrorState';

afterEach(cleanup);

describe('ErrorState actions', () => {
  it('shows each action as a button, before Back', () => {
    const write = vi.fn();
    const remove = vi.fn();
    render(
      <ErrorState
        title="You're not on this gig any more"
        body="An admin took you off."
        onBack={() => {}}
        backLabel="Close"
        actions={[
          { label: 'Message the admin', onClick: write },
          { label: 'Remove notice', onClick: remove },
        ]}
      />,
    );
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['Message the admin', 'Remove notice', 'Close']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove notice' }));
    expect(remove).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Message the admin' }));
    expect(write).toHaveBeenCalledTimes(1);
  });
});
