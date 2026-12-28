/** Walk 7, F2: "Riverstone Hall" over "Glenwood Manor" doesn't save the Manor's street. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import type React from 'react';
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ inputId, value, onChange, below }: { inputId?: string; value: string; onChange: (v: string) => void; below?: React.ReactNode }) => (
    <>
      <input id={inputId} data-testid="venue" value={value} onChange={(e) => onChange(e.target.value)} />
      {below}
    </>
  ),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Barn Wedding', status: 'CONFIRMED', eventType: 'gig', date: '2099-06-06', time: '21:00', timeSet: true,
  location: 'Glenwood Manor', venueName: 'Glenwood Manor', venueAddress: '14 Orchard Rd, Rhinebeck', venueCity: 'Rhinebeck', price: '1800', members: [], color: '',
} as never;
const open = () => {
  const api = { saveFields: vi.fn(async (_p: Record<string, unknown>) => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() };
  render(<OverviewEditSheets card="venue" onClose={() => {}} event={gig} kind="gig" api={api as never} lineup={[]} allEvents={[]} currentUserId="u1" />);
  return api;
};
const name = (v: string) => fireEvent.change(screen.getByTestId('venue'), { target: { value: v } });
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
const save = () => fireEvent.click(screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0]);

describe('a venue typed over another on the gig page', () => {
  it('saves no street and no city of the first one', () => {
    const api = open();
    name('Riverstone Hall');
    expect([value('Address'), value('City')]).toEqual(['', '']);
    save();
    expect(api.saveFields.mock.calls[0][0]).toMatchObject({ venue_name: 'Riverstone Hall', venue_address: null, venue_city: null });
  });
  it('one tap puts them back', () => {
    open();
    name('Riverstone Hall');
    fireEvent.click(screen.getByRole('button', { name: 'Keep 14 Orchard Rd' }));
    expect([value('Address'), value('City')]).toEqual(['14 Orchard Rd', 'Rhinebeck']);
    expect(screen.queryByTestId('keep-address')).toBeNull();
  });
  it('a corrected spelling keeps them and asks nothing', () => {
    open();
    name('Glenwod Manor');
    expect(value('Address')).toBe('14 Orchard Rd');
    expect(screen.queryByTestId('keep-address')).toBeNull();
  });
});
