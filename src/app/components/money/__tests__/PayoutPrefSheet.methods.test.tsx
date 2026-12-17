/**
 * UX audit 12-15 D-8: "How I get paid" showed all 15 methods as one chip wall
 * (6 rows on a phone) and asked a New York musician for an "IBAN", inviting
 * full account numbers that the admins of every band they're in can read.
 * Now: the methods of the band's currency first, the rest behind More methods,
 * and Bank in dollars warns against account numbers (IBAN stays for euros).
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { payoutShortList } from '@/lib/payouts';

vi.mock('@/lib/services/payouts', () => ({ setMyPayoutPref: vi.fn(async () => ({ data: null, error: null })) }));

import { PayoutPrefSheet } from '../PayoutPrefSheet';
import { setActiveCurrency } from '@/lib/currency';

afterEach(() => {
  cleanup();
  setActiveCurrency('USD');
});

describe('How I get paid: methods', () => {
  it('the short list follows the currency', () => {
    expect(payoutShortList('USD')).toEqual(['zelle', 'venmo', 'cashapp', 'paypal', 'cash', 'check', 'bank']);
    expect(payoutShortList('EUR')).toEqual(['bank', 'paypal', 'revolut', 'wise', 'bizum', 'satispay', 'cash']);
    expect(payoutShortList('GBP')).toEqual(['bank', 'paypal', 'revolut', 'wise', 'cash']);
  });

  it('dollars: seven methods, More methods for the rest; Bank warns about account numbers', () => {
    setActiveCurrency('USD');
    render(<PayoutPrefSheet open onClose={() => {}} current={null} onSaved={() => {}} />);
    const group = screen.getByRole('group', { name: 'Preferred method' });
    expect(group.querySelectorAll('button')).toHaveLength(8); // 7 + More methods
    expect(screen.queryByRole('button', { name: 'Bizum' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bank transfer' }));
    expect(screen.queryByText('IBAN or account details')).toBeNull();
    expect(screen.getByText(/Don’t type full account numbers here/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More methods' }));
    expect(screen.getByRole('button', { name: 'Bizum' })).toBeTruthy();
  });

  it('euros: Bank asks for the IBAN; a saved method outside the list still shows', () => {
    setActiveCurrency('EUR');
    render(<PayoutPrefSheet open onClose={() => {}} current={{ method: 'upi', handle: 'ana@upi' } as any} onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: 'UPI' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bank transfer' }));
    expect(screen.getByText('IBAN or account details')).toBeTruthy();
  });
});
