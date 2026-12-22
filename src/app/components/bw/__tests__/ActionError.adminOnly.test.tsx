/**
 * Hub review of 316: a permission refusal ("Only band admins can do this.")
 * offers "Ask an admin", which opens the band's members, never Try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ActionError } from '../SaveStatus';

afterEach(cleanup);

describe('ActionError and a permission refusal', () => {
  it('offers Ask an admin, which opens the band members, instead of Try again', () => {
    const retry = vi.fn();
    const seen = vi.fn();
    window.addEventListener('push-navigate', seen);
    render(<ActionError message="Not saved. Only band admins can do this." onRetry={retry} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask an admin' }));
    expect(retry).not.toHaveBeenCalled();
    expect((seen.mock.calls[0][0] as CustomEvent).detail).toEqual({ screen: 'bandMembers' });
    window.removeEventListener('push-navigate', seen);
  });

  it('any other failure keeps Try again', () => {
    const retry = vi.fn();
    render(<ActionError message="Not saved. Check your connection and try again." onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
