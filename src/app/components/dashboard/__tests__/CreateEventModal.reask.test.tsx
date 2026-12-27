import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// Owner 12-16 (258): editing a band event, a new day or start time asks the
// lineup's yes again on the server. The wizard says so before Save.
// Band, pricing, songs and tasks come from mocks; the pickers are plain inputs.
const band = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/songs', async (orig) => ({
  setlistOrder: (await orig<typeof import('@/lib/services/songs')>()).setlistOrder,
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));

// The shared setup mocks ResizeObserver with an arrow function, which
// vitest 4 cannot call with `new`.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const drafts = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn() }));
afterEach(cleanup);
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ value, onChange }: { value?: string; onChange: (d: string) => void }) => (
    <input data-testid="cem-date" value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { CreateEventModal } from '../CreateEventModal';

const gig = {
  id: 3, eventId: 'evt-3', band_id: 'band-1', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club',
  date: '2099-11-13', time: '21:00', endTime: '23:30', location: 'The Loft', price: '1200',
};
const open = (editingEvent: Record<string, unknown> = gig) => {
  render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={editingEvent as never} currentUserId="me" />);
  // Editing opens on the summary: the date and times are in their own section.
  fireEvent.click(screen.getByText('Date, time & venue'));
};
const note = () => screen.queryByTestId('date-reask-note');

describe('editing a gig: a new date asks the lineup again', () => {
  it('opened as it is: no line', () => {
    open();
    expect(note()).toBeNull();
  });

  it('a new day: said before Save', () => {
    open();
    fireEvent.change(screen.getAllByTestId('cem-date')[0]!, { target: { value: '2099-11-20' } });
    expect(note()?.textContent).toBe('Everyone who said yes will be asked again for the new date.');
  });

  it('a new start time: for the new time; the end time alone: nothing', () => {
    open();
    fireEvent.change(screen.getAllByTestId('cem-end-time')[0]!, { target: { value: '23:59' } });
    expect(note()).toBeNull();
    fireEvent.change(screen.getAllByTestId('cem-start-time')[0]!, { target: { value: '20:30' } });
    expect(note()?.textContent).toBe('Everyone who said yes will be asked again for the new time.');
  });
});

// Second review of 25417754a (MEDIUM 2, #73): a gig with no start time
// opened at 19:00 (the app's placeholder) and saved it, so 258 asked everyone
// again for a time nobody set.
describe('editing a gig with no start time', () => {
  const timeless = { ...gig, time: '19:00', timeSet: false };
  it('opens with no start time and no line', () => {
    open(timeless);
    expect((screen.getAllByTestId('cem-start-time')[0] as HTMLInputElement).value).toBe('');
    expect(note()).toBeNull();
  });

  it('saved as it is: still no start time', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={timeless as never} currentUserId="me" />);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const sent = (onCreate.mock.calls[0] as unknown[])[0] as { details: { time: string; startTime: string } };
    expect(sent.details.time).toBe('');
    expect(sent.details.startTime).toBe('');
  });

  it('a gig with a time opens on it, as before', () => {
    open();
    expect((screen.getAllByTestId('cem-start-time')[0] as HTMLInputElement).value).toBe('21:00');
  });
});

// Third review of 5363f52c3 (LOW 1): a gig with no end time got 23:30 on any
// edit (a residency night then left its series, 263 compares end_time).
describe('editing a gig with no end time', () => {
  const open_ended = { ...gig, endTime: undefined };
  it('opens with no end time and saves none', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={open_ended as never} currentUserId="me" />);
    fireEvent.click(screen.getByText('Date, time & venue'));
    expect((screen.getAllByTestId('cem-end-time')[0] as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const sent = (onCreate.mock.calls[0] as unknown[])[0] as { details: { endTime: string } };
    expect(sent.details.endTime).toBe('');
  });

  it('a gig with an end time opens on it, as before', () => {
    open();
    expect((screen.getAllByTestId('cem-end-time')[0] as HTMLInputElement).value).toBe('23:30');
  });
});
