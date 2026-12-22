import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// Review of E1, M2: a draft put the whole form back over a gig moved on another device meanwhile,
// and the save wrote its old date as if it had been changed here.
const h = vi.hoisted(() => ({ edits: [] as Array<{ updates: object; opened: Record<string, unknown> }> }));
vi.mock('@/lib/services/eventRowSave', () => ({
  rowClashes: vi.fn(async () => []),
  saveEventRow: vi.fn(async (_id: string, edit: never) => { h.edits.push(edit); return { kind: 'saved', row: {} }; }),
}));
import { PersonalGigModal } from '../PersonalGigModal';

const gig = (over: Record<string, unknown> = {}) => {
  const row = { title: 'Solo set', event_date: '2027-01-23', start_time: '20:00', end_time: '23:00', venue_name: 'Pier 17 Loft', fee: 100, notes: null as string | null, ...over };
  return { id: 'e1', title: row.title, eventDate: row.event_date, startTime: row.start_time, endTime: row.end_time, venueName: row.venue_name, fee: row.fee, notes: row.notes ?? '', opened: row };
};
const open = (data: ReturnType<typeof gig>) => render(<PersonalGigModal isOpen onClose={() => {}} userId="A" initialData={data} />);
const typeNotes = (words: string) => fireEvent.change(document.querySelector('textarea')!, { target: { value: words } });
const save = async () => {
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(h.edits).toHaveLength(1));
  return h.edits[0];
};

beforeEach(() => { h.edits = []; localStorage.clear(); });
afterEach(cleanup);

it('the gig moved meanwhile: the draft’s notes are back, the new day stays', async () => {
  const first = open(gig());
  typeNotes('Bring the small PA');
  first.unmount();
  open(gig({ event_date: '2027-01-24' }));
  expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Bring the small PA');
  expect(await save()).toMatchObject({ updates: { notes: 'Bring the small PA' }, opened: { event_date: '2027-01-24', notes: null } });
  expect(h.edits[0].updates).not.toHaveProperty('event_date');
});

it('the same field changed there too: saved over the one the draft was made on, so it is asked', async () => {
  const first = open(gig());
  typeNotes('Bring the small PA');
  first.unmount();
  open(gig({ notes: 'Load in from Kent Ave' }));
  expect(await save()).toMatchObject({ updates: { notes: 'Bring the small PA' }, opened: { notes: null } });
});

it('kept as a draft twice, it still knows what it was made on', async () => {
  const first = open(gig());
  typeNotes('Bring the small PA');
  first.unmount();
  const second = open(gig({ notes: 'Load in from Kent Ave' }));
  fireEvent.change(screen.getByDisplayValue('Solo set'), { target: { value: 'Solo set, two hours' } });
  second.unmount();
  open(gig({ notes: 'Load in from Kent Ave', event_date: '2027-01-24' }));
  const { updates, opened } = await save();
  expect(updates).toEqual({ title: 'Solo set, two hours', notes: 'Bring the small PA' });
  expect(opened).toMatchObject({ notes: null, event_date: '2027-01-24' });
});
