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

  it('no longer an admin (219): Ask an admin too, a retry would fail the same way', () => {
    render(<ActionError message="Not saved: you’re not an admin anymore." onRetry={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
  });

  it('inside Members, which answers itself, nothing else is opened', () => {
    const seen = vi.fn();
    const here = vi.fn((e: Event) => e.preventDefault());
    window.addEventListener('push-navigate', seen);
    window.addEventListener('bw-ask-admin', here);
    render(<ActionError message="Not saved. Only band admins can do this." />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask an admin' }));
    expect(here).toHaveBeenCalledTimes(1);
    expect(seen).not.toHaveBeenCalled();
    window.removeEventListener('push-navigate', seen);
    window.removeEventListener('bw-ask-admin', here);
  });

  it('any other failure keeps Try again', () => {
    const retry = vi.fn();
    render(<ActionError message="Not saved. Check your connection and try again." onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
