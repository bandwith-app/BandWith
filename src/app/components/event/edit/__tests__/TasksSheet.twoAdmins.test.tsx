/**
 * Final audit before the release, M3: another admin changes the to-dos while
 * the Tasks sheet is open (the page refreshes under it). What they added is not
 * deleted by this Save, and each to-do goes with what it was on opening.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));
vi.mock('@/lib/services/taskTemplates', async (orig) => ({ ...(await orig<object>()), listTemplates: vi.fn(async () => ({ data: [], error: null })) }));

import { OverviewEditSheets } from '../OverviewEditSheets';

afterEach(cleanup);

const gig = {
  id: 'g1', eventId: 'g1', band_id: 'b1', title: 'Brooklyn Bowl', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-12', time: '20:00', timeSet: true, location: 'Williamsburg', price: '0', members: [], color: '',
} as any;
const task = (id: string, title: string, people: string[] = []) => ({
  id, event_id: 'g1', title, is_completed: false, due_date: null, assigned_to: people[0] ?? null, assignee_ids: people, required: false, notes: null,
});

describe('the Tasks sheet with someone else on the same list', () => {
  it('keeps what they added meanwhile, and says what each to-do was on opening', async () => {
    const api = { saveFields: vi.fn(), saveFees: vi.fn(), saveLineup: vi.fn(), saveTasks: vi.fn(async () => null), moveDateOnly: vi.fn() } as any;
    const sheet = (tasks: any[]) => <OverviewEditSheets card="tasks" onClose={() => {}} event={gig} kind="gig" api={api} lineup={[]} tasks={tasks} />;
    const { rerender } = render(sheet([task('pa', 'Rent PA'), task('van', 'Book van')]));
    await act(async () => {});
    // Marta renames one and adds another: the page reads them again.
    rerender(sheet([task('pa', 'Rent PA and monitors'), task('van', 'Book van'), task('new', 'Print setlists')]));
    fireEvent.change(screen.getByDisplayValue('Book van'), { target: { value: 'Book the big van' } });
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0]); });
    expect(api.saveTasks).toHaveBeenCalledTimes(1);
    const [drafts, originalIds] = api.saveTasks.mock.calls[0];
    expect(originalIds).toEqual(['pa', 'van']);
    expect(drafts).toMatchObject([
      { id: 'pa', title: 'Rent PA', was: { title: 'Rent PA', assigneeIds: [] } },
      { id: 'van', title: 'Book the big van', was: { title: 'Book van', assigneeIds: [] } },
    ]);
  });
});
