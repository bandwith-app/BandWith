/**
 * Dec 20 feedback 104 and 301: "Poll availability" takes everything set in
 * New rehearsal (people, songs, the room's cost; tasks, the repeat and the
 * session come back with Schedule directly), says it once at the top
 * ("Already set"), and the day picked there survives the round trip.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';

const band = {
  id: 'b1',
  name: 'Band',
  members: [
    { user_id: 'a1', profile: { full_name: 'Leo M.' } },
    { user_id: 'u2', profile: { full_name: 'Marta C.' } },
    { user_id: 'u3', profile: { full_name: 'Jonah R.' } },
    { user_id: 'u4', profile: { full_name: 'Lena P.' } },
    { user_id: 'u5', profile: { full_name: 'Sam O.' } },
  ],
};
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: band, refreshMembers: () => {} }),
}));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  createOrPublishAdminPoll: vi.fn(),
}));

import { RehearsalPollModal } from '../RehearsalPollModal';
import type { RehearsalCarry } from '../types';

const song = (id: string, title: string) => ({ id, title, artist: '', duration: '3:30', priority: 'medium' as const, type: 'song' as const });
const task = { id: 't1', text: 'Bring the new charts', type: 'bring' as const, assignedTo: ['all'], completed: false };
const carry: RehearsalCarry = {
  title: 'Extra rehearsal',
  date: '2099-11-27',
  start: '19:00',
  end: '21:00',
  audienceIds: ['a1', 'u2'],
  setlist: [song('s1', 'Golden Hour'), song('s2', 'Night Drive')],
  tasks: [task],
  cost: { venueType: 'paid', showCost: true, totalCost: '40', splitMethod: 'equal' },
  recurrence: 'weekly',
  type: 'vocals',
};

afterEach(cleanup);

const open = (back = vi.fn()) => {
  render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" onScheduleDirectly={back} carry={carry} />);
  return back;
};

describe('New rehearsal → poll → back keeps everything (104, 301)', () => {
  it('the poll starts from the people, songs and cost picked, and says so once', async () => {
    open();
    await act(async () => {});
    // Each on its own row; what has no row here is said once under them.
    expect(screen.getByTestId('poll-who').textContent).toMatch(/2 musicians/);
    expect(screen.getByTestId('poll-songs').textContent).toContain('Golden Hour, Night Drive');
    expect(screen.getByTestId('poll-cost').textContent).toMatch(/[$€]40/);
    const row = screen.getByTestId('poll-already-set');
    expect(row.textContent).toContain('Already set');
    expect(row.textContent).toContain('1 to-do · Weekly');
    fireEvent.click(screen.getByRole('button', { name: /^Room cost/ }));
    expect(screen.getByDisplayValue('40')).toBeTruthy();
  });

  it('Schedule directly brings back the same people, songs, cost, tasks, repeat and session', async () => {
    const back = open();
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(back).toHaveBeenCalledTimes(1);
    const out = back.mock.calls[0][0] as RehearsalCarry;
    expect(out.audienceIds?.slice().sort()).toEqual(['a1', 'u2']);
    expect(out.setlist?.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(out.cost).toMatchObject({ venueType: 'paid', totalCost: '40' });
    expect(out.tasks).toEqual([task]);
    expect(out.recurrence).toBe('weekly');
    expect(out.type).toBe('vocals');
  });

  it('the day picked there is the poll’s first date, and comes back (301)', async () => {
    const back = open();
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect((back.mock.calls[0][0] as RehearsalCarry).date).toBe('2099-11-27');
  });
});

// Review M5: nobody picked in New rehearsal, then Poll availability: the whole
// band was ticked and would be notified.
describe('nobody picked stays nobody picked (106)', () => {
  it('only the admin is ticked to vote, and Schedule directly still has nobody', async () => {
    const back = vi.fn();
    render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" onScheduleDirectly={back} carry={{ title: 'Extra rehearsal', audienceNone: true }} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^Who votes/ }));
    expect(screen.getByRole('group', { name: 'Who votes' }).textContent).toContain('1 of 5');
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    const out = back.mock.calls[0][0] as RehearsalCarry;
    expect(out.audienceNone).toBe(true);
    expect(out.audienceIds).toBeUndefined();
  });

  // R8: everyone ticked, Schedule directly: it came back as nobody.
  it('everyone ticked is no longer nobody', async () => {
    const back = vi.fn();
    render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" onScheduleDirectly={back} carry={{ title: 'Extra rehearsal', audienceNone: true }} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^Who votes/ }));
    const who = screen.getByRole('group', { name: 'Who votes' });
    for (const name of ['Marta', 'Jonah', 'Lena', 'Sam']) {
      fireEvent.click(within(who).getByRole('button', { name: new RegExp(name) }));
    }
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    const out = back.mock.calls[0][0] as RehearsalCarry;
    expect(out.audienceNone).toBeUndefined();
    expect(out.audienceIds).toBeUndefined();
  });
});
