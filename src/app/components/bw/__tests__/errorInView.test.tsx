/**
 * Walk 9, G3: with no signal, "Mark as sent" said why under its own fixed button (1024x768). A sheet whose foot
 * doesn't scroll brings the error that comes into view.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BwSheet } from '../Screen';
import { FullScreenSheet } from '../Sheets';
import { FormError } from '../Form';
import { PayoutSheet } from '@/app/components/event/PayoutSheet';

const seen = vi.fn();
const had = Element.prototype.scrollIntoView;
beforeEach(() => {
  seen.mockClear();
  Element.prototype.scrollIntoView = function (this: Element, how) {
    seen(this.textContent, how);
  };
});
afterEach(() => {
  cleanup();
  Element.prototype.scrollIntoView = had;
});
const settle = () => act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });

const Failing: React.FC<{ Sheet: typeof BwSheet | typeof FullScreenSheet; first?: string }> = ({ Sheet, first }) => {
  const [error, setError] = React.useState(first ?? '');
  const [name, setName] = React.useState('');
  return (
    <Sheet open onClose={() => {}} title="Payout" footer={<button type="button" onClick={() => setError((e) => `${e}No signal.`)}>Send</button>}>
      <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      {name === 'x' && <p role="alert">Too short</p>}
      <p>{name}</p>
      {error && <FormError>{error}</FormError>}
    </Sheet>
  );
};

describe.each([['BwSheet', BwSheet], ['FullScreenSheet', FullScreenSheet]] as const)('%s: the error is seen', (_, Sheet) => {
  it('when it comes, and when its words change', async () => {
    render(<Failing Sheet={Sheet} />);
    await settle();
    expect(seen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(seen).toHaveBeenCalledWith('No signal.', { block: 'nearest' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(seen).toHaveBeenCalledWith('No signal.No signal.', { block: 'nearest' }));
  });
  it('one that was there as it opened doesn’t move it, nor does what is typed', async () => {
    render(<Failing Sheet={Sheet} first="Not read." />);
    await settle();
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'x' } });
    await settle();
    expect(screen.getByText('Too short')).toBeTruthy();
    expect(seen).not.toHaveBeenCalled();
  });
});

it('"Mark as sent" with no signal: the reason is brought above the button', async () => {
  const sheet = (error: string | null) => <PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-28" onConfirm={() => {}} error={error} />;
  const { rerender } = render(sheet(null));
  await settle();
  rerender(sheet('You’re offline.'));
  await waitFor(() => expect(seen).toHaveBeenCalledWith('You’re offline.', { block: 'nearest' }));
});
