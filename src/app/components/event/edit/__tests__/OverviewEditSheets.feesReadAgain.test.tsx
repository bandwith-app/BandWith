/**
 * Fee and Lineup open while the payouts fail to load and then arrive: what was typed stays, a fee
 * that never loaded shows nothing (not "0") and takes its real value, unless one was typed.
 */
import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Sam R.' } },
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
const lineup = (leo: number, sam: number, more: Record<string, unknown> = {}) =>
  [
    { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Lead vocals', status: 'confirmed', fee: leo, ...more },
    { userId: 'u2', name: 'Sam R.', initials: 'SR', role: 'Guitar', status: 'confirmed', fee: sam, ...more },
  ] as any;
const read = lineup(250, 300);
const kept = lineup(250, 300, { feeUnknown: true });
const never = lineup(0, 0, { feeUnknown: true, feeNotRead: true });

const api = () => ({ saveFields: vi.fn(async () => null), saveFees: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(), moveDateOnly: vi.fn() });
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0] as HTMLButtonElement;
const fee = (name: string) => (screen.getByLabelText(`Fee for ${name}`) as HTMLInputElement).value;
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(`Fee for ${name}`), { target: { value } });
/** The sheet over `first`; the returned function puts the next lineup under it. */
const open = (card: 'fee' | 'lineup', first: any) => {
  const a = api();
  const sheet = (rows: any, event = gig) => <OverviewEditSheets card={card} onClose={() => {}} event={event} kind="gig" api={a as any} tasks={[]} lineup={rows} />;
  const { rerender } = render(sheet(first));
  return { a, now: (rows: any, event = gig) => rerender(sheet(rows, event)) };
};
/** What the save sends for the two of them: the fee it replaces and the new one. */
const sentFor = (card: 'fee' | 'lineup', a: ReturnType<typeof api>) => {
  const call = (card === 'fee' ? a.saveFees : a.saveLineup).mock.calls[0] as unknown as any[];
  return (card === 'fee' ? call[1] : call[4]).members.filter((m: any) => m.fee !== m.expected).map((m: any) => [m.user_id, m.expected, m.fee]);
};

afterEach(cleanup);

describe.each(['fee', 'lineup'] as const)('%s open while the payouts are read again', (card) => {
  it('they fail and come back: the fee being typed stays, and is saved over the one it replaces', () => {
    const { a, now } = open(card, read);
    type('Leo M.', '400');
    now(kept);
    expect(save()).toBeDisabled();
    now(read);
    expect(fee('Leo M.')).toBe('400');
    expect(fee('Sam R.')).toBe('300');
    fireEvent.click(save());
    expect(sentFor(card, a)).toEqual([['u1', 250, 400]]);
  });

  it('never loaded: no "0" and no total from it, then the real fees', () => {
    const { now } = open(card, never);
    expect(fee('Leo M.')).toBe('');
    expect(screen.queryByText('Extra band fee / services')).toBeNull();
    expect(screen.queryByText('Total estimate')).toBeNull();
    expect(save()).toBeDisabled();
    now(read);
    expect(fee('Leo M.')).toBe('250');
    expect(fee('Sam R.')).toBe('300');
    expect(screen.getByText('Extra band fee / services')).toBeTruthy();
  });

  it('never loaded, and one was typed meanwhile: it stays, over the real one', () => {
    const { a, now } = open(card, never);
    type('Leo M.', '400');
    now(read);
    expect(fee('Leo M.')).toBe('400');
    expect(fee('Sam R.')).toBe('300');
    fireEvent.click(save());
    expect(sentFor(card, a)).toEqual([['u1', 250, 400]]);
  });

  it('nothing typed: a fee someone else changed meanwhile shows', () => {
    const { now } = open(card, kept);
    now(lineup(275, 300));
    expect(fee('Leo M.')).toBe('275');
  });
});

it('never loaded, one typed, and another admin made the gig TBD meanwhile: it stays TBD', () => {
  const { a, now } = open('fee', never);
  type('Leo M.', '400');
  now(lineup(0, 0), { ...gig, price: '0', paymentStatus: 'tbd' });
  expect(screen.getByText('TBD')).toBeTruthy();
  expect(screen.queryByLabelText('Fee for Leo M.')).toBeNull();
  fireEvent.click(save());
  expect(a.saveFees).not.toHaveBeenCalled();
});

it('a preset picked while the fees never loaded: a made-up fee never takes the place of the real one', () => {
  const { now } = open('lineup', never);
  fireEvent.click(screen.getByRole('button', { name: 'Full band' }));
  expect(fee('Sam R.')).toBe('');
  now(read);
  expect(fee('Leo M.')).toBe('250');
  expect(fee('Sam R.')).toBe('300');
});
