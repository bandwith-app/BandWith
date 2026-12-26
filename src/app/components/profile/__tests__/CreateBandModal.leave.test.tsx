/**
 * Dec 20 feedback 215: New band asks before losing what was typed (X, Back);
 * untouched it just closes.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, within, act } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn() }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn() }) }));
vi.mock('@/lib/services/bands', () => ({ createBand: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateBandModal } from '../CreateBandModal';
import { handleBackFromStack } from '@/lib/backStack';
import { runGuarded } from '@/lib/unsavedGuard';
import { createBand } from '@/lib/services/bands';

afterEach(cleanup);

describe('New band: leaving (215)', () => {
  it('untouched: the arrow closes at once', () => {
    const onClose = vi.fn();
    render(<CreateBandModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('typed: the arrow and Back ask "Leave without saving?"; Keep editing keeps it, Discard closes', async () => {
    const onClose = vi.fn();
    render(<CreateBandModal isOpen onClose={onClose} />);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Hudson Line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const ask = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('Hudson Line');
    act(() => {
      expect(handleBackFromStack()).toBe(true);
    });
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Leave without saving?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('New band: a move while it is being created (review)', () => {
  it('waits for the create; if it fails, it asks, and Keep editing keeps the typed band', async () => {
    let finish!: (v: unknown) => void;
    vi.mocked(createBand).mockImplementationOnce(() => new Promise((r) => (finish = r)) as never);
    render(<CreateBandModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Hudson Line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create the band' }));
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    expect(go).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull();
    await act(async () => finish({ data: null, error: new Error('Failed to fetch') }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Leave without saving?' })).getByRole('button', { name: 'Keep editing' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('Hudson Line');
  });
});
