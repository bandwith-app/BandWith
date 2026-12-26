/**
 * Dec 22: a musician added in "Edit lineup" came with $250, the app's starting rate, in a
 * band that never set its rates. Now no fee, unless the band or the musician has one; and
 * who is unticked and ticked again keeps the fee the gig had for them.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

const db = vi.hoisted(() => ({ settings: null as Record<string, unknown> | null, wait: null as Promise<void> | null }));
const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Jonah R.' } },
];
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: roster }, isAdmin: true }) }));
vi.mock('@/lib/services/bandPrivate', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandPrivate')>()),
  getBandPrivate: vi.fn(async () => (await db.wait, { data: [{ band_id: 'b1', private: { pricing_settings: db.settings } }], error: null })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '21:00', timeSet: true, location: 'Rooftop', price: '600', members: [], color: '', paymentStatus: 'pending',
} as any;
const lineup = [{ userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Vocals', status: 'confirmed', fee: 600 }] as any;
const open = async () => {
  render(<OverviewEditSheets card="lineup" onClose={() => {}} event={gig} kind="gig" api={{ saveFields: vi.fn(), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() } as any} lineup={lineup} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
};
const fee = (name: string) => (screen.getByRole('spinbutton', { name: new RegExp(name) }) as HTMLInputElement).value;

beforeEach(() => { db.settings = { currency: 'USD' }; db.wait = null; });

describe('a musician added to a gig’s lineup', () => {
  it('no rates set: no fee', async () => {
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Jonah R.' }));
    await waitFor(() => expect(fee('Jonah')).toBe(''));
  });

  it('the band’s saved rates: their amount', async () => {
    db.settings = { band_id: 'b1', currency: 'USD', core_members_count: 4, base_musician_rate: 400, core_member_rate: 400 };
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Jonah R.' }));
    await waitFor(() => expect(fee('Jonah')).toBe('400'));
  });

  it('added before the band’s rates came: their amount as soon as they do', async () => {
    let arrive = () => {};
    db.wait = new Promise<void>((r) => { arrive = r; });
    db.settings = { band_id: 'b1', currency: 'USD', core_members_count: 4, base_musician_rate: 400, core_member_rate: 400 };
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Jonah R.' }));
    await waitFor(() => expect(fee('Jonah')).toBe(''));
    await act(async () => { arrive(); });
    await waitFor(() => expect(fee('Jonah')).toBe('400'));
  });

  it('unticked and ticked again: the fee the gig had, not nothing', async () => {
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Leo M.' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Leo M.' }));
    await waitFor(() => expect(fee('Leo')).toBe('600'));
  });

  it('a musician with no fee on the gig: an empty field, and a 0 typed stays', async () => {
    render(<OverviewEditSheets card="lineup" onClose={() => {}} event={gig} kind="gig" api={{ saveFields: vi.fn(), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() } as any} lineup={[{ ...lineup[0], fee: 0 }]} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(fee('Leo')).toBe('');
    fireEvent.change(screen.getByRole('spinbutton', { name: /Leo/ }), { target: { value: '0' } });
    expect(fee('Leo')).toBe('0');
  });
});
