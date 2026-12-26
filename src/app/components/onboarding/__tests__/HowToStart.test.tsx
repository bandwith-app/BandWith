/** First arrival (2.0): how to start is asked before anything is typed, so nobody makes a band by mistake. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ list: null as object | null }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@example.com' }, signOut: vi.fn(async () => ({ error: null })) }) }));
vi.mock('@/app/hooks/useWaitingSiteSetlist', () => ({ useWaitingSiteSetlist: () => h.list }));

import { HowToStart } from '../HowToStart';

const on = { onBack: vi.fn(), onInvite: vi.fn(), onCreateBand: vi.fn(), onNoBand: vi.fn() };
afterEach(() => {
  cleanup();
  h.list = null;
  Object.values(on).forEach((f) => f.mockClear());
});

describe('How do you start?', () => {
  it('the invite, a band, no band: one tap each, and nothing to fill in', () => {
    render(<HowToStart {...on} />);
    expect(screen.queryByRole('textbox')).toBeNull();
    const rows = within(screen.getByRole('region', { name: 'Pick one' })).getAllByRole('button');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringMatching(/^I have an invite/), expect.stringMatching(/^Create a band/), expect.stringMatching(/^No band yet/)]);
    fireEvent.click(rows[0]);
    fireEvent.click(rows[1]);
    fireEvent.click(rows[2]);
    expect(on.onInvite).toHaveBeenCalledTimes(1);
    expect(on.onCreateBand).toHaveBeenCalledTimes(1);
    expect(on.onNoBand).toHaveBeenCalledTimes(1);
  });
  it('on the Duo laptop the title holds the upper half and everything to tap but Back starts on the lower one', () => {
    const { container } = render(<HowToStart {...on} />);
    const page = container.querySelector('.bw-auth-screen')!;
    expect(page).toHaveClass('bw-fold-form');
    const [head, body] = [...page.children] as HTMLElement[];
    expect(within(head).getByRole('heading', { level: 1 })).toHaveTextContent('How do you start?');
    expect(within(head).getAllByRole('button')).toHaveLength(1);
    expect(within(body).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
  it('while the account is set up a second tap does nothing; a failure is said', () => {
    const { rerender } = render(<HowToStart {...on} loading />);
    fireEvent.click(screen.getByRole('button', { name: /^No band yet/ }));
    expect(on.onNoBand).not.toHaveBeenCalled();
    rerender(<HowToStart {...on} error="No connection." />);
    expect(screen.getByRole('alert')).toHaveTextContent('No connection.');
  });
  it('who made a setlist on the website reads that it comes with the band', () => {
    h.list = { id: 's', list: {} };
    render(<HowToStart {...on} />);
    expect(screen.getByRole('button', { name: /^Create a band/ })).toHaveTextContent('Your setlist from the website comes with it');
  });
});
