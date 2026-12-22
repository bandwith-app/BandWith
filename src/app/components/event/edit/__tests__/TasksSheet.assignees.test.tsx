/**
 * Cases 235 and 239 (12-20), the gig/rehearsal Tasks sheet (EDIT on TASKS).
 * 235: every task can be given to one or more people ("Who does it?"), the
 *      new one being typed too. Saved, the person is told by the server.
 * 239: a to-do list loaded here keeps its "Required".
 * Made-up band (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';

vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: () => null,
}));
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
const roster = [
  { user_id: 'u1', role: 'admin', profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', profile: { full_name: 'Marta C.' } },
  { user_id: 'u3', role: 'member', profile: { full_name: 'Jonah R.' } },
];
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: roster }, isAdmin: true }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/taskTemplates')>()),
  listTemplates: vi.fn(async () => ({
    data: [
      {
        id: 'tt1', band_id: 'b1', name: 'Club gig', description: '', category: 'other', is_default: true, created_at: '',
        tasks: [
          { id: 'x1', title: 'Pack the truck', dueOffset: -1, required: true },
          { id: 'x2', title: 'Soundcheck', dueOffset: 0, required: false },
        ],
      },
    ],
    error: null,
  })),
}));

import { OverviewEditSheets } from '../OverviewEditSheets';
import type { EventTask } from '@/lib/services/eventTasks';

// Whole screens render here: slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

afterEach(cleanup);

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-06', time: '21:00', timeSet: true, location: 'Brooklyn Rooftop', price: '1800', members: [], color: '',
  paymentStatus: 'pending',
} as any;
const lineup = [
  { userId: 'u1', name: 'Leo M.', initials: 'LM', role: 'Vocals', status: 'confirmed', fee: 300 },
  { userId: 'u2', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 300 },
] as any;
const saved = (id: string, title: string, extra: Partial<EventTask> = {}): EventTask => ({
  id, event_id: 'g1', title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [], required: false, notes: null, ...extra,
});

const open = (tasks: EventTask[]) => {
  const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(async () => null), saveTasks: vi.fn(async () => null), moveDateOnly: vi.fn() };
  render(<OverviewEditSheets card="tasks" onClose={() => {}} event={gig} kind="gig" api={api as any} lineup={lineup} tasks={tasks} currentUserId="u1" />);
  return api;
};
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0];
const pick = (who: string, name: string) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }));
  fireEvent.click(within(screen.getByRole('group', { name: who })).getByRole('button', { name }));
};

describe('235: who does it', () => {
  it('a saved task and the one being typed get their people; Save sends them', async () => {
    const api = open([saved('t1', 'Bring the PA')]);
    pick('Who does Bring the PA?', 'Jonah R.');
    expect(screen.getByRole('button', { name: /^Who does Bring the PA\?/ }).textContent).toContain('Jonah R.');

    fireEvent.change(screen.getByLabelText('New task'), { target: { value: 'Print setlists' } });
    pick('Who does the new task?', 'Marta C.');
    fireEvent.click(within(screen.getByRole('group', { name: 'Who does the new task?' })).getByRole('button', { name: 'Leo M.' }));
    fireEvent.click(save());

    await waitFor(() => expect(api.saveTasks).toHaveBeenCalledTimes(1));
    const [drafts, originalIds] = api.saveTasks.mock.calls[0] as unknown as [any[], string[]];
    expect(originalIds).toEqual(['t1']);
    expect(drafts[0]).toMatchObject({ id: 't1', title: 'Bring the PA', assigneeIds: ['u3'] });
    expect(drafts[1]).toMatchObject({ title: 'Print setlists', assigneeIds: ['u2', 'u1'] });
  });

  it('opens on who already does it, and taking someone off is a change to save', async () => {
    const api = open([saved('t1', 'Print setlists', { assignee_ids: ['u2', 'u1'] })]);
    const who = screen.getByRole('button', { name: /^Who does Print setlists\?/ });
    expect(who.textContent).toContain('Marta C., Leo M.');
    pick('Who does Print setlists?', 'Leo M.');
    fireEvent.click(save());
    await waitFor(() => expect(api.saveTasks).toHaveBeenCalledTimes(1));
    expect((api.saveTasks.mock.calls[0] as unknown as [any[]])[0][0]).toMatchObject({ assigneeIds: ['u2'] });
  });
});

describe('239: a to-do list keeps Required', () => {
  it('loaded on a gig with no tasks, its Required task is saved required', async () => {
    const api = open([]);
    fireEvent.click(await screen.findByRole('button', { name: /Club gig/ }));
    fireEvent.click(save());
    await waitFor(() => expect(api.saveTasks).toHaveBeenCalledTimes(1));
    const drafts = (api.saveTasks.mock.calls[0] as unknown as [any[]])[0];
    expect(drafts[0]).toMatchObject({ title: 'Pack the truck', required: true, dueOffset: -1 });
    expect(drafts[1]).toMatchObject({ title: 'Soundcheck', required: false });
  });
});
