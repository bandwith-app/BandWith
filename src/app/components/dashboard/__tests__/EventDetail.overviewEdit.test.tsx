import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// Every query resolves empty; the event row update and the lineup are mocked.
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
const mocks = vi.hoisted(() => ({
  updateEvent: vi.fn(),
  reloadMembers: vi.fn(),
  cancelledNow: false,
  members: [
    { userId: 'u-1', name: 'Ada Admin', initials: 'AA', role: 'Guitar', fee: 400, status: 'confirmed' },
    { userId: 'u-2', name: 'Bo Bass', initials: 'BB', role: 'Bass', fee: 400, status: 'pending' },
  ],
}));
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: mocks.updateEvent,
}));
vi.mock('@/lib/services/cancelledMeanwhile', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/cancelledMeanwhile')>()),
  isCancelledNow: async () => mocks.cancelledNow,
}));
// The fields are compared in eventRowSave.test.ts: here, only what the card sends.
vi.mock('@/lib/services/eventRowSave', () => ({
  rowClashes: async () => [],
  saveEventRow: async (id: string, edit: { updates: Record<string, unknown> }) => {
    const { error } = await mocks.updateEvent(id, edit.updates);
    return error ? { kind: 'error', error } : { kind: 'saved', row: edit.updates };
  },
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: mocks.members,
    loading: false,
    error: null,
    paidSupported: false,
    markAllPaid: vi.fn(),
    markingPaid: false,
    markError: null,
    reload: mocks.reloadMembers,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
// Signed in, as in the app: a save reads this account's queue first.
setOfflineQueueUser('u-1');
import type { EventData } from '../EventCard';

/** U2.2 part 2: edit, calendar, revert and delete live in the page's Options sheet. */
const openOption = async (name: string) => {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Options' }))[0]);
  const sheet = await screen.findByRole('dialog', { name: /Options/ });
  fireEvent.click(within(sheet).getByRole('button', { name }));
};

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Wedding Rossi',
  status: 'CONFIRMED',
  eventType: 'wedding',
  date: '2099-12-12',
  time: '19:30',
  location: 'Villa Clara',
  venueName: 'Villa Clara',
  price: '1000',
  members: [],
  color: '#000',
};

const rehearsal: EventData = {
  ...gig,
  id: 2,
  eventId: 'evt-r',
  title: 'Band rehearsal',
  status: 'REHEARSAL',
  eventType: 'rehearsal',
  time: '19:00',
  endTime: '22:00',
  location: 'Studio 5',
  venueName: 'Studio 5',
  price: '0',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.cancelledNow = false;
});

const editActions = () => screen.queryAllByRole('button', { name: /^EDIT: / });
/** The open editor sheet with this title (sheets are unnamed dialogs on <body>). */
const sheet = async (title: string) => {
  await screen.findByText(title);
  const found = screen.getAllByRole('dialog').find((d) => within(d).queryByText(title));
  if (!found) throw new Error(`No sheet "${title}"`);
  return found;
};

describe('EventDetail: one overview to edit the event', () => {
  it('cancelled by another admin while a sheet is open: the sheet stays, with what was typed (review 3)', async () => {
    const props = { onClose: vi.fn(), onEdit: vi.fn(), onChat: vi.fn(), isAdmin: true, currentUserId: 'u-1' };
    const { rerender } = render(<EventDetail event={gig} {...props} />);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    fireEvent.click(editActions().find((b) => /LINEUP/.test(b.getAttribute('aria-label') || ''))!);
    const bo = () => screen.getByRole('checkbox', { name: 'Bo Bass' });
    const before = bo().getAttribute('aria-checked');
    fireEvent.click(bo());
    rerender(<EventDetail event={{ ...gig, status: 'DRAFT', cancelled: true } as EventData} {...props} />);
    expect(bo().getAttribute('aria-checked')).not.toBe(before);
  });

  it('cancelled while the title and date are open: Save writes nothing and says why (review 4)', async () => {
    const props = { onClose: vi.fn(), onEdit: vi.fn(), onChat: vi.fn(), isAdmin: true, currentUserId: 'u-1' };
    const { rerender } = render(<EventDetail event={gig} {...props} />);
    await openOption('Edit title, date & times');
    const title = () => screen.getByLabelText('Event title') as HTMLInputElement;
    await sheet('Title, date & times');
    fireEvent.change(title(), { target: { value: 'Wedding Rossi & Bianchi' } });
    mocks.cancelledNow = true;
    rerender(<EventDetail event={{ ...gig, status: 'DRAFT', cancelled: true } as EventData} {...props} />);
    await act(async () => {
      fireEvent.click(within(await sheet('Title, date & times')).getByRole('button', { name: /^Save$/ }));
    });
    expect(await screen.findByText('This event was canceled meanwhile, so your changes weren’t saved. They’re still here.')).toBeTruthy();
    expect(mocks.updateEvent).not.toHaveBeenCalled();
    expect(title().value).toBe('Wedding Rossi & Bianchi');
  });

  it('admin: every card has its EDIT, none opens the Edit page, and there is no Edit button at the bottom', async () => {
    const onEdit = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={onEdit} onChat={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));

    const labels = editActions().map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(expect.arrayContaining([expect.stringMatching(/LINEUP/), 'EDIT: Client']));
    // Nothing written for the band yet: only the way to fill it in.
    expect(screen.getByRole('button', { name: 'Add sets, dress code, meal' })).toBeTruthy();
    // The hero's title & times edit is in Options (U2.2 part 2), not a header pencil.
    expect(screen.queryByRole('button', { name: 'Edit title, date & times' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Options' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Edit venue' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Edit fee' })).toBeTruthy();
    // The bottom row is the chat only: no plain "EDIT" pill.
    expect(screen.queryByRole('button', { name: /^EDIT$/ })).toBeNull();
    expect(screen.getByRole('button', { name: /EVENT CHAT/ })).toBeTruthy();

    for (const b of editActions()) {
      fireEvent.click(b);
      fireEvent.keyDown(document, { key: 'Escape' });
    }
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('admin edits the title and times from the hero; Save writes the card once', async () => {
    mocks.updateEvent.mockResolvedValue({ data: {}, error: null });
    const onEventUpdated = vi.fn();
    const onToast = vi.fn();
    render(
      <EventDetail event={gig} onClose={vi.fn()} onEventUpdated={onEventUpdated} onToast={onToast} isAdmin currentUserId="u-1" />,
    );
    await openOption('Edit title, date & times');
    const dialog = await sheet('Title, date & times');
    const save = within(dialog).getByRole('button', { name: /^Save$/ });
    expect((save as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(within(dialog).getByLabelText('Event title'), { target: { value: 'Wedding Rossi & Bianchi' } });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    await act(async () => {
      fireEvent.click(save);
    });
    await waitFor(() => expect(mocks.updateEvent).toHaveBeenCalledTimes(1));
    // Only what changed is written (urgent 12-20 #73): the times stay as they are.
    expect(mocks.updateEvent).toHaveBeenCalledWith('evt-a', { title: 'Wedding Rossi & Bianchi' });
    expect(onEventUpdated).toHaveBeenCalled();
    expect(onToast).toHaveBeenCalledWith('Event updated!', 'success');
    // Shown at once, before the events list reloads.
    await waitFor(() => expect(screen.getAllByText('Wedding Rossi & Bianchi').length).toBeGreaterThan(0));
  });

  it('rehearsal admin: studio cost, focus songs, notes and to-dos are edited on their cards', async () => {
    const onEdit = vi.fn();
    render(<EventDetail event={rehearsal} onClose={vi.fn()} onEdit={onEdit} onChat={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    const labels = editActions().map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(expect.arrayContaining(['EDIT: STUDIO COST', 'EDIT: NOTES FOR THE BAND', expect.stringMatching(/^EDIT: SONGS/)]));
    expect(screen.queryByRole('button', { name: /^EDIT$/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'EDIT: STUDIO COST' }));
    expect(await sheet('Studio cost')).toBeTruthy();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('no place written yet: "Add a venue" for who can, "No venue yet" for the others, never a pencil alone or "TBD"', async () => {
    const nowhere = { ...rehearsal, location: '', venueName: '' } as EventData;
    render(<EventDetail event={nowhere} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin currentUserId="u-1" />);
    await screen.findAllByText('Band rehearsal');
    expect(screen.queryByRole('button', { name: 'Edit venue' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a venue' })[0]);
    expect(await sheet('Venue & location')).toBeTruthy();
    cleanup();
    render(<EventDetail event={nowhere} onClose={vi.fn()} onEdit={vi.fn()} isAdmin={false} userResponse="accepted" currentUserId="u-2" />);
    await screen.findAllByText('Band rehearsal');
    expect(screen.queryByRole('button', { name: 'Add a venue' })).toBeNull();
    expect(screen.getAllByText('No venue yet').length).toBeGreaterThan(0);
    expect(screen.queryByText('TBD')).toBeNull();
  });

  it('members keep the read-only overview', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} onEdit={vi.fn()} isAdmin={false} userResponse="accepted" currentUserId="u-2" />);
    await waitFor(() => expect(screen.getByTestId('row-lineup').textContent).toMatch(/\d of \d going/));
    expect(editActions()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Edit title, date & times' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit venue' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit fee' })).toBeNull();
  });
});
