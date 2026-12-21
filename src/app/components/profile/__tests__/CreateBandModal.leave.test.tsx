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

afterEach(cleanup);

describe('New band: leaving (215)', () => {
  it('untouched: X closes at once', () => {
    const onClose = vi.fn();
    render(<CreateBandModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('typed: X and Back ask "Leave without saving?"; Keep editing keeps it, Discard closes', async () => {
    const onClose = vi.fn();
    render(<CreateBandModal isOpen onClose={onClose} />);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Hudson Line' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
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
