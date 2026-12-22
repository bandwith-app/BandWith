/**
 * Case 80 (Dec 20 feedback): in "Edit lineup" whoever said they can't make it was ticked like
 * everyone else, with nothing saying so (the gig page said "Declined"). Now each name keeps its
 * answer while editing, and who can't make it has Find a sub right there.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Jonah R.' } },
  { user_id: 'u3', role: 'member', profile: { full_name: 'Marta C.' } },
];
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: roster }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '21:00', timeSet: true, location: 'Rooftop', price: '1800', members: [], color: '',
  paymentStatus: 'pending',
} as any;
const lineup = [
  { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Vocals', status: 'confirmed', fee: 600 },
  { userId: 'u2', name: 'Jonah R.', initials: 'JR', role: 'Bass', status: 'declined', fee: 600 },
  { userId: 'u3', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 600 },
] as any;
const api = () => ({ saveFields: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });

describe('case 80: Edit lineup shows the answers', () => {
  it("who can't make it reads so, with Find a sub; the others show Going", () => {
    const findSub = vi.fn();
    render(<OverviewEditSheets card="lineup" onClose={() => {}} event={gig} kind="gig" api={api() as any} tasks={[]} lineup={lineup} onFindSub={findSub} />);
    const jonah = screen.getByRole('checkbox', { name: 'Jonah R.' }).parentElement as HTMLElement;
    expect(jonah.textContent).toContain("Can't make it");
    const leo = screen.getByRole('checkbox', { name: 'Leo M.' }).parentElement as HTMLElement;
    expect(leo.textContent).toContain('Going');
    fireEvent.click(within(jonah).getByRole('button', { name: 'Find a sub' }));
    expect(findSub).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u2' }));
  });
});
