/**
 * Third walk P1: who left the band (or was removed) is never "can't be there", as if only away that night.
 * The same words on Home's next gig, its Lineup box, Your turn, What changed, the gig's page, the lineup
 * sheet, an invitation and who sings what.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

const roster = vi.hoisted(() => [
  { user_id: 'leo', role: 'admin', is_active: true, profile: { full_name: 'Leo M.' } },
  { user_id: 'sam', role: 'member', is_active: true, profile: { full_name: 'Sam R.' } },
]);
vi.mock('@/lib/BandContext', () => {
  const band = { id: 'b1', members: roster };
  return { useBand: () => ({ bands: [], selectedBand: band, isAdmin: true }), useOptionalBand: () => ({ bands: [band], selectedBand: band, isAdmin: true }) };
});
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'leo' } }), useAuth: () => ({ user: { id: 'leo' } }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));

import { computeReadiness } from '@/lib/readiness';
import { lineupSoFar } from '@/lib/lineupSoFar';
import { t } from '@/lib/i18n';
import type { TurnItem } from '@/lib/yourTurn';
import { whatChanged, type Present } from '@/lib/whatChanged';
import { lineupNo, readinessItemLabel } from '../ReadinessSection';
import { LineupSoFar } from '../LineupSoFar';
import { MemberRow } from '../parts';
import { OverviewEditSheets } from '../edit/OverviewEditSheets';
import { DayLineup, DayNews } from '@/app/components/home/HomeDay';
import { YourTurnList } from '@/app/components/home/YourTurnList';
import { WhoSingsWhatSheet } from '@/app/components/songs/WhoSingsWhat';

vi.setConfig({ testTimeout: 20_000 });
afterEach(cleanup);

const CANT = /can.t (be there|make it)|declined/i;
const marta = { userId: 'marta', name: 'Marta C.', status: 'declined', left: true };
const jonah = { userId: 'jonah', name: 'Jonah R.', status: 'declined', left: true };
const sam = { userId: 'sam', name: 'Sam R.', status: 'declined' };
const leo = { userId: 'leo', name: 'Leo M.', status: 'confirmed' };
const base = { timeSet: true, venueSet: true, setlistSongs: 3, tasks: [] };
const lineupItem = (lineup: object[]) => computeReadiness({ ...base, lineup }).items.find((i) => i.key === 'lineup')!;

describe('the next gig card and the gig’s checks', () => {
  it('one who left', () => {
    expect(lineupNo(lineupItem([leo, marta]), t)).toBe('Marta C. is no longer in the band');
    expect(readinessItemLabel(lineupItem([leo, marta]), t)).toBe('Lineup · 1 of 2 confirmed · Marta C. is no longer in the band');
  });
  it('the gig’s page marks them its own way: the same words', () =>
    expect(lineupNo(lineupItem([leo, { ...marta, left: undefined, leftBand: true }]), t)).toBe('Marta C. is no longer in the band'));
  it('two who left', () => expect(lineupNo(lineupItem([leo, marta, jonah]), t)).toBe('Marta C. and Jonah R. are no longer in the band'));
  it('one who left and one who can’t: each their own', () =>
    expect(lineupNo(lineupItem([leo, marta, sam]), t)).toBe('Marta C. is no longer in the band · Sam R. can’t be there'));
  it('a sub plays for who left: nothing about a missing place', () =>
    expect(lineupNo(lineupItem([leo, { ...marta, coveredBy: { name: 'Dana K.', role: null } }]), t)).toBe(''));
});

it('Home’s Lineup box', () => {
  render(<DayLineup lineup={[leo, marta, sam]} canFindSub onRetry={() => {}} onOpen={() => {}} />);
  const row = (name: string) => screen.getByText(name).closest('li')!;
  expect(within(row('Marta C.')).getByText('No longer in the band')).toBeTruthy();
  expect(within(row('Sam R.')).getByText('Can’t be there')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Find a sub: Marta C.' })).toBeTruthy();
});

describe('Your turn', () => {
  const show = (people: { userId: string; name: string; left?: boolean; me?: boolean }[]) => {
    const item: TurnItem = { kind: 'out', id: 'o', event: { id: 'e1', title: 'Rooftop Session', date: '2027-01-15', type: 'gig' }, people: people.map((p) => ({ me: false, ...p })), sortKey: 'a' };
    render(<YourTurnList items={[item]} isAdmin handlers={{ onOpenEvent: vi.fn() } as never} />);
    return screen.getByTestId('your-turn').textContent ?? '';
  };
  it('two who left', () => {
    const text = show([marta, jonah]);
    expect(text).toContain('Marta and Jonah are no longer in the band');
    expect(text).not.toMatch(CANT);
  });
  it('one who left, one who can’t', () => expect(show([marta, sam])).toContain("Marta is no longer in the band · Sam can't make it"));
  it('one who left, me who can’t', () => expect(show([marta, { userId: 'leo', name: 'Leo M.', me: true }])).toContain("Marta is no longer in the band · You can't make it"));
  it('nobody left: counted, as before', () => expect(show([{ ...marta, left: undefined }, sam])).toContain("2 can't make it"));
});

it('What changed', () => {
  const row = { id: 'n1', type: 'member_dropped_out', created_at: '2027-01-02T10:00:00Z', band_id: 'b1', data: { event_id: 'e1', band_id: 'b1', response: 'declined', member_user_id: 'marta' } };
  const present: Present = {
    event: () => ({ title: 'Rooftop Session', date: '2027-01-15', status: 'CONFIRMED', over: false }),
    answer: () => ({ name: 'Marta C.', status: 'declined', left: true }),
    mine: () => ({ paid: false }),
    member: () => undefined,
  };
  const list = whatChanged([row as never], { bandId: 'b1', now: new Date('2027-01-02T12:00:00Z'), present });
  render(<DayNews changes={{ list: () => list, unread: false, onOpen: () => {}, onRetry: () => {} }} above={null} />);
  expect(document.body.textContent).toContain('Marta C. is no longer in the band');
  expect(document.body.textContent).not.toMatch(CANT);
});

it('the gig’s page: a row', () => {
  render(<MemberRow member={{ ...marta, left: undefined, leftBand: true, initials: 'MC', role: 'Keys', fee: 0 } as never} />);
  expect(screen.getByText('No longer in the band')).toBeTruthy();
});

it('the gig’s page: the lineup sheet', () => {
  const event = { id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig', date: '2099-06-06', time: '17:00', timeSet: true, location: 'Pier 9', price: '900', members: [], color: '', paymentStatus: 'pending' };
  const on = (m: object) => ({ initials: 'XX', role: 'Keys', fee: 100, ...m });
  render(<OverviewEditSheets card="lineup" onClose={() => {}} event={event as never} kind="gig" api={{} as never} tasks={[]} lineup={[on(leo), on(sam), on({ ...marta, left: undefined, leftBand: true })] as never} />);
  const row = (name: string) => screen.getByRole('checkbox', { name }).textContent;
  expect(row('Marta C.')).toContain('No longer in the band');
  expect(row('Marta C.')).not.toMatch(CANT);
  expect(row('Sam R.')).toContain("Can't make it");
});

it('an invitation or a chat: the lineup so far', () => {
  const summary = lineupSoFar({
    rows: [{ user_id: 'leo', status: 'confirmed' }, { user_id: 'marta', status: 'declined' }, { user_id: 'sam', status: 'declined' }],
    roster: new Map([['leo', { name: 'Leo M.' }], ['sam', { name: 'Sam R.' }]]),
    extraNames: new Map([['marta', 'Marta C.']]), viewerId: 'leo', unknownName: '?',
  });
  render(<LineupSoFar lineup={summary} />);
  expect(screen.getByRole('heading').textContent).toBe('Lineup · 1 of 3 confirmed · Marta C. is no longer in the band · Sam R. can’t be there');
  const row = (name: string) => screen.getAllByRole('listitem').find((li) => li.textContent?.includes(name))!.textContent;
  expect(row('Marta C.')).toContain('No longer in the band');
  expect(row('Marta C.')).not.toMatch(CANT);
  expect(row('Sam R.')).toContain('Declined');
  cleanup();
  // The roster isn't here yet: nobody is said to have left.
  const unread = lineupSoFar({ rows: [{ user_id: 'marta', status: 'declined' }], roster: new Map(), unknownName: '?' });
  expect(unread.people[0].left).toBeFalsy();
});

it('who sings what on a setlist', () => {
  render(<WhoSingsWhatSheet songTitle="Ferry Lights" parts={['lead', 'v2']} lyrics={'Hold the rail'} song={{ lead: ['leo'], v2: ['marta'] } as never} onClose={() => {}} onSave={async () => null} />);
  expect(screen.getByRole('group', { name: 'Singers' }).textContent).toContain('No longer in the band');
});
