/**
 * Plan F1 (decision D5): a gig whose quote the client accepted is worth the
 * quote total. Another amount needs a reason; "Match the quote" fixes it.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';

// Musicians $800 + $800, extra band fee $1,600: the gig says $3,200.
const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Hudson Valley Wedding', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '17:00', timeSet: true, location: 'Glenwood Manor', price: '3200', members: [], color: '',
  paymentStatus: 'pending', internalNotes: 'Client prefers Venmo.',
} as any;
const lineup = [
  { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Lead vocals', status: 'confirmed', fee: 800 },
  { userId: 'u2', name: 'Sam R.', initials: 'SR', role: 'Guitar', status: 'confirmed', fee: 800 },
] as any;
const agreed = { total: 3600, currency: 'USD', ref: 'BW-2026-0042' };

const setup = (event = gig) => {
  const api = { saveFields: vi.fn(async () => null), saveFees: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() };
  render(<OverviewEditSheets card="fee" onClose={() => {}} event={event} kind="gig" api={api as any} lineup={lineup} agreed={agreed} />);
  return api;
};
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;
const extraField = () => screen.getByLabelText('Extra band fee / services') as HTMLInputElement;

describe('the gig fee against the accepted quote', () => {
  it('shows the accepted quote and asks why the gig differs; Save waits for a reason', () => {
    const api = setup();
    expect(screen.getByText('Accepted quote · BW-2026-0042')).toBeTruthy();
    expect(screen.getByText(/The gig is \D?3,200, not the \D?3,600 the client accepted/)).toBeTruthy();
    fireEvent.change(extraField(), { target: { value: '1500' } });
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Why it differs (required)'), { target: { value: 'Cash discount' } });
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    expect(api.saveFees).toHaveBeenCalledWith(
      expect.objectContaining({ fee: 3100, internal_notes: 'Client prefers Venmo.\nFee vs quote: Cash discount' }),
      expect.objectContaining({ expectedFee: 3200 }),
    );
  });

  it('Save says what it waits for, and a tap on that goes to the reason', () => {
    setup();
    fireEvent.change(extraField(), { target: { value: '1500' } });
    expect(save().getAttribute('aria-describedby')).toBeTruthy();
    const why = screen.getByRole('button', { name: 'Say why it differs to save.' });
    expect(document.getElementById(save().getAttribute('aria-describedby')!)?.contains(why)).toBe(true);
    const reason = screen.getByLabelText('Why it differs (required)');
    const shown = vi.fn();
    reason.scrollIntoView = shown;
    fireEvent.click(why);
    expect(document.activeElement).toBe(reason);
    expect(shown).toHaveBeenCalled();
    fireEvent.change(reason, { target: { value: 'Cash discount' } });
    expect(screen.queryByRole('button', { name: 'Say why it differs to save.' })).toBeNull();
  });

  it('"Match the quote" brings the gig to the quote total and drops the old reason', () => {
    const api = setup({ ...gig, internalNotes: 'Client prefers Venmo.\nFee vs quote: Old deal' });
    fireEvent.click(screen.getByRole('button', { name: 'Match the quote' }));
    expect(extraField().value).toBe('2000');
    expect(screen.getByText('Same amount as the quote the client accepted.')).toBeTruthy();
    fireEvent.click(save());
    expect(api.saveFees).toHaveBeenCalledWith(expect.objectContaining({ fee: 3600, internal_notes: 'Client prefers Venmo.' }), expect.objectContaining({ expectedFee: 3200 }));
  });

  it('a gig at the quote total asks nothing', () => {
    setup({ ...gig, price: '3600' });
    expect(screen.getByText('Same amount as the quote the client accepted.')).toBeTruthy();
    expect(screen.queryByLabelText('Why it differs (required)')).toBeNull();
  });
});
