/**
 * Dec 22: a new band was in euros wherever it was made, and nothing said so. The form that
 * makes it shows the currency of where the device is; one tap changes it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ createBand: vi.fn(async () => ({ data: null, error: new Error('stop here') })) }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn(async () => {}) }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn(async () => {}) }) }));
vi.mock('@/lib/services/bands', () => ({ createBand: h.createBand }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CurrencyPicker } from '../CurrencyPicker';
import { CreateBandModal } from '@/app/components/profile/CreateBandModal';

const inZone = (timeZone: string) =>
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone, locale: 'en-US' } as Intl.ResolvedDateTimeFormatOptions);
beforeEach(() => {
  vi.restoreAllMocks();
  h.createBand.mockClear();
});

describe('the currency of a new band', () => {
  it('is a named group of four choices, each with its code and its name', () => {
    const onChange = vi.fn();
    render(<CurrencyPicker value="USD" onChange={onChange} />);
    const group = screen.getByRole('group', { name: 'Currency' });
    expect(group.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['EUR, Euro', 'USD, US Dollar', 'GBP, British Pound', 'CHF, Swiss Franc']);
    expect(screen.getByRole('radio', { name: /USD/ })).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('radio', { name: /GBP/ }));
    expect(onChange).toHaveBeenCalledWith('GBP');
  });

  it.each([['America/New_York', 'USD'], ['Europe/London', 'GBP'], ['Europe/Rome', 'EUR'], ['Europe/Zurich', 'CHF'], ['America/Sao_Paulo', 'USD']])('New band in %s: %s is picked and sent', async (zone, code) => {
    inZone(zone);
    render(<CreateBandModal isOpen onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Photo and currency/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    expect(screen.getByRole('radio', { name: new RegExp(code) })).toHaveProperty('checked', true);
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Nina Ortiz Live' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the band' }));
    await waitFor(() => expect(h.createBand).toHaveBeenCalledWith(expect.objectContaining({ currency: code })));
  });

  it('one tap on another one, and that is sent', async () => {
    inZone('America/New_York');
    render(<CreateBandModal isOpen onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Photo and currency/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Nina Ortiz Live' } });
    fireEvent.click(screen.getByRole('radio', { name: /EUR/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create the band' }));
    await waitFor(() => expect(h.createBand).toHaveBeenCalledWith(expect.objectContaining({ currency: 'EUR' })));
  });
});
