/**
 * Hub review of 316: a permission refusal ("Only band admins can do this.")
 * offers "Ask an admin", which opens the band's members, never Try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ActionError, AskAdminHere, NoAdmins } from '../SaveStatus';
import { LoadFailed } from '../LoadFailed';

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

  it('a private song (My songs): no admin to ask, it says what can be, and Try again', () => {
    const retry = vi.fn();
    render(
      <NoAdmins.Provider value>
        <ActionError message="Not saved. You can’t change this anymore: ask a band admin." onRetry={retry} />
        <ActionError message="Not saved. You’re offline." onRetry={retry} />
      </NoAdmins.Provider>,
    );
    const [refused, other] = screen.getAllByRole('alert');
    expect(refused.textContent).toBe('Not saved. This song is in another account of yours, or it was deleted.Try again');
    expect(other.textContent).toContain('You’re offline.');
    expect(screen.queryByText(/admin/i)).toBeNull();
  });

  it('inside Members, which answers itself, nothing else is opened', () => {
    const seen = vi.fn();
    const here = vi.fn();
    window.addEventListener('push-navigate', seen);
    render(
      <AskAdminHere.Provider value={here}>
        <ActionError message="Not saved. Only band admins can do this." />
      </AskAdminHere.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask an admin' }));
    expect(here).toHaveBeenCalledTimes(1);
    expect(seen).not.toHaveBeenCalled();
    window.removeEventListener('push-navigate', seen);
  });

  it('any other failure keeps Try again', () => {
    const retry = vi.fn();
    render(<ActionError message="Not saved. Check your connection and try again." onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe('"Try again" is said once (198, 211, 254, 304)', () => {
  it('the button says it, the text doesn’t', () => {
    render(<ActionError message="Not deleted. Try again." onRetry={vi.fn()} />);
    expect(screen.getByRole('alert').querySelector('p')!.textContent).toBe('Not deleted.');
    expect(screen.getAllByText(/try again/i)).toHaveLength(1);
  });
  it('the same for a list that didn’t load', () => {
    render(<LoadFailed message="Could not load the suggestions. Try again." onRetry={vi.fn()} />);
    expect(screen.getAllByText(/try again/i)).toHaveLength(1);
  });
  it('with no button the text still says what to do', () => {
    render(<ActionError message="Not deleted. Try again." />);
    expect(screen.getByRole('alert').textContent).toContain('Try again.');
  });
});
