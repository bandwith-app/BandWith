/**
 * Codex review 12-13 A3 (review of #561): the lineup shown can refresh live
 * while a sheet is open (another admin's edit). The change saved is the one
 * made from what the sheet opened with: a member added meanwhile is never
 * removed, nor their fee set to 0.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Sam R.' } },
  { user_id: 'dr', role: 'member', profile: { full_name: 'Kim D.' } },
];
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: roster }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Hudson Valley Wedding', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '17:00', timeSet: true, location: 'Glenwood Manor', price: '1600', members: [], color: '',
  paymentStatus: 'pending',
} as any;
const two = [
  { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Lead vocals', status: 'confirmed', fee: 800 },
  { userId: 'u2', name: 'Sam R.', initials: 'SR', role: 'Guitar', status: 'confirmed', fee: 800 },
] as any;
const three = [...two, { userId: 'dr', name: 'Kim D.', initials: 'KD', role: 'Drums', status: 'pending', fee: 500 }] as any;

const api = () => ({ saveFields: vi.fn(async () => null), saveFees: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;

describe('a sheet saves the change from the lineup it opened with', () => {
  it('lineup: the drummer added while it was open is not in the base, so he is not removed', () => {
    const a = api();
    const props = { onClose: () => {}, event: gig, kind: 'gig' as const, api: a as any, tasks: [] };
    const { rerender } = render(<OverviewEditSheets card="lineup" {...props} lineup={two} />);
    rerender(<OverviewEditSheets card="lineup" {...props} lineup={three} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam R.' }));
    fireEvent.click(save());
    expect(a.saveLineup).toHaveBeenCalledTimes(1);
    const [wanted, , , loadedIds] = (a.saveLineup.mock.calls[0] as unknown) as [Array<{ user_id: string }>, unknown, unknown, string[]];
    expect(loadedIds).toEqual(['u1', 'u2']);
    expect(wanted.map((r) => r.user_id)).toEqual(['u1']);
  });

  it('lineup: cancelled by someone else while it was open, it is still saved as the gig it opened as (so refused)', () => {
    const a = api();
    const props = { onClose: () => {}, kind: 'gig' as const, api: a as any, tasks: [], lineup: two };
    const { rerender } = render(<OverviewEditSheets card="lineup" {...props} event={gig} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam R.' }));
    rerender(<OverviewEditSheets card="lineup" {...props} event={{ ...gig, status: 'DRAFT', cancelled: true }} />);
    fireEvent.click(save());
    expect((a.saveLineup.mock.calls[0] as unknown[])[6]).toBe('gig');
  });

  it('fee: the drummer added while it was open keeps his fee and is not sent', () => {
    const a = api();
    const props = { onClose: () => {}, event: gig, kind: 'gig' as const, api: a as any, tasks: [] };
    const { rerender } = render(<OverviewEditSheets card="fee" {...props} lineup={two} />);
    rerender(<OverviewEditSheets card="fee" {...props} lineup={three} />);
    const leo = screen.getByLabelText('Fee for Leo M.') as HTMLInputElement;
    fireEvent.change(leo, { target: { value: '900' } });
    fireEvent.click(save());
    expect(a.saveLineup).not.toHaveBeenCalled();
    const [, sheet] = (a.saveFees.mock.calls[0] as unknown) as [unknown, { members: unknown[] }];
    expect(sheet.members).toEqual([
      { user_id: 'u1', name: 'Leo M.', expected: 800, fee: 900 },
      { user_id: 'u2', name: 'Sam R.', expected: 800, fee: 800 },
    ]);
  });
});
