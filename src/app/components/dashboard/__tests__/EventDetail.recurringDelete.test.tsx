import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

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
  members: [
    { userId: 'u-1', name: 'Ada Admin', initials: 'AA', role: 'Guitar', fee: 400, status: 'confirmed' },
    { userId: 'u-2', name: 'Bo Bass', initials: 'BB', role: 'Bass', fee: 400, status: 'pending' },
  ],
}));
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: mocks.updateEvent,
}));
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co');
const cal = vi.hoisted(() => ({ openExternal: vi.fn() }));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: cal.openExternal }));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useCalendarToken: () => ({ token: 'c'.repeat(64), loading: false }),
  // #285 (182): Add to calendar asks for a one-event link and whether the old link needs a look.
  // Stand-ins as in EventDetail.calendar.test.tsx (the real hooks read the session).
  useEventCalendarToken: () => ({ token: 'd'.repeat(64), loading: false, legacy: false }),
  useCalendarLinkReview: () => false,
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

// The venue field: a pick from the suggestions is one button here.

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

/** U2.2 part 2: edit, calendar, revert and delete live in the page's Options sheet. */
const openOption = async (name: string) => {
  fireEvent.click((await screen.findAllByRole('button', { name: 'Options' }))[0]);
  const sheet = await screen.findByRole('dialog', { name: /Options/ });
  fireEvent.click(within(sheet).getByRole('button', { name }));
};

/** Audit 05 #4: deleting one date of a weekly rehearsal must not delete the series. */
const rehearsal: EventData = {
  id: 1,
  eventId: '11111111-2222-4333-8444-555555555555',
  band_id: 'band-1',
  band_name: 'Velvet Static',
  title: 'Weekly rehearsal',
  status: 'REHEARSAL',
  eventType: 'rehearsal',
  date: '2099-12-19',
  time: '20:00',
  location: 'Studio 4',
  price: '0',
  members: [],
  color: '#000',
  is_recurring: true,
  recurrence_rule: { frequency: 'weekly', interval: 1 },
} as EventData;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = (event: EventData, onDelete = vi.fn()) => {
  render(<EventDetail event={event} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-1" isAdmin onDelete={onDelete} />);
  return onDelete;
};

describe('Event detail: deleting a repeating rehearsal (audit 05 #4)', () => {
  it('offers this date or the whole series, and this date is the first choice', async () => {
    const onDelete = show(rehearsal);
    await openOption('Delete this rehearsal');
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel this date/ }));
    expect(onDelete).toHaveBeenCalledWith('date');
  });

  it('the whole series is still there as its own choice', async () => {
    const onDelete = show(rehearsal);
    await openOption('Delete this rehearsal');
    fireEvent.click(screen.getByRole('button', { name: 'Delete the whole series' }));
    // The subs asked are read first (#743).
    const ask = await screen.findByRole('dialog', { name: 'Delete the whole series?' });
    await waitFor(() => expect((within(ask).getByRole('button', { name: 'Confirm delete' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(ask).getByRole('button', { name: 'Confirm delete' }));
    expect(onDelete).toHaveBeenCalledWith('series', expect.anything(), expect.anything());
  });

  it('the whole series asks once: how many dates, and who is told (walk B7)', async () => {
    const onDelete = show({ ...rehearsal, recurrence_rule: { frequency: 'weekly', interval: 1, until: '2100-01-09', skip_dates: ['2099-12-26'] } } as EventData);
    await openOption('Delete this rehearsal');
    fireEvent.click(screen.getByRole('button', { name: 'Delete the whole series' }));
    const ask = await screen.findByRole('dialog', { name: 'Delete the whole series?' });
    expect(onDelete).not.toHaveBeenCalled();
    expect(ask.textContent).toMatch(/3 dates, Sat, Dec 19, 2099 to Sat, Jan 9, 2100/);
    expect(ask.textContent).toContain('Told: 1 musician.');
    fireEvent.click(within(ask).getAllByRole('button', { name: 'Keep the series' }).pop()!);
    expect(onDelete).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete the whole series?' })).toBeNull());
  });

  it('with no end there is no number to say: every date from the next one on', async () => {
    show(rehearsal);
    await openOption('Delete this rehearsal');
    fireEvent.click(screen.getByRole('button', { name: 'Delete the whole series' }));
    expect((await screen.findByRole('dialog', { name: 'Delete the whole series?' })).textContent).toContain('Every date from Sat, Dec 19, 2099 on');
  });

  it('a one-off rehearsal keeps the single confirm', async () => {
    const onDelete = show({ ...rehearsal, is_recurring: false, recurrence_rule: undefined } as EventData);
    await openOption('Delete this rehearsal');
    expect(screen.queryByRole('button', { name: /^Cancel this date/ })).toBeNull();
    // The subs asked are read first (#743).
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    // With its to-dos as they are here (none read: not known): what comes in it before a delete kept for later is sent is asked about.
    expect(onDelete).toHaveBeenCalledWith(undefined, expect.anything(), expect.objectContaining({ todos: [] }));
  });

  it('the app takes only that date out of the series, before any delete of the event row', () => {
    const start = appSource.indexOf('const handleEventDelete = async');
    const body = appSource.slice(start, appSource.indexOf("from('events')\n          .delete()", start));
    expect(body).toMatch(/scope === 'date'[\s\S]*deleteRehearsalDate\(selectedEvent\)[\s\S]*return;/);
    expect(appSource).toMatch(/onDelete=\{\(scope, subs, inside\) => inItemBand\(selectedEvent\.band_id, "delete this event", \(\) => handleEventDelete\(scope, subs, inside\)\)\}/);
  });
});

describe('Claude #297 r5: deleted dates (minors 2, 5, 6)', () => {
  const later = { ...rehearsal, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2099-12-19', '2099-12-26', '2000-01-01'] } } as EventData;
  const showWith = (event: EventData, extra: Record<string, unknown> = {}) =>
    render(<EventDetail event={event} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-1" onDelete={vi.fn()} {...extra} />);

  it('minor 6: a deleted date opened from its push is shown as cancelled, with no RSVP', async () => {
    showWith(later, { isAdmin: false, canRespond: true, onRespond: vi.fn() });
    expect(await screen.findByTestId('ed-date-cancelled')).toBeTruthy();
    expect(screen.getByText('This date was canceled')).toBeTruthy();
    expect(screen.getByText('CANCELED')).toBeTruthy();
    expect(screen.queryByText('Are you coming?')).toBeNull();
    // A member has no Restore.
    expect(screen.queryByRole('button', { name: /Restore this date/ })).toBeNull();
  });

  it('minor 5: an admin restores the cancelled date, and "Delete this date" is not offered on it', async () => {
    const onRestoreDate = vi.fn();
    showWith(later, { isAdmin: true, onRestoreDate });
    fireEvent.click(await screen.findByRole('button', { name: /Restore this date/ }));
    expect(onRestoreDate).toHaveBeenCalledWith('2099-12-19');
    await openOption('Delete this rehearsal');
    expect(screen.queryByRole('button', { name: /^Cancel this date/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete the whole series' })).toBeTruthy();
  });

  it('minor 5: the series lists its other deleted dates still to come for admins, each with Restore', async () => {
    const onRestoreDate = vi.fn();
    showWith({ ...later, date: '2099-12-12' } as EventData, { isAdmin: true, onRestoreDate });
    const list = await screen.findByTestId('ed-deleted-dates');
    const rows = list.querySelectorAll('li');
    expect(rows).toHaveLength(2); // 2000-01-01 is past
    fireEvent.click(screen.getAllByRole('button', { name: /^Restore / })[1]);
    expect(onRestoreDate).toHaveBeenCalledWith('2099-12-26');
    expect(screen.queryByTestId('ed-date-cancelled')).toBeNull();
  });

  // 357: a date the band moved is not a canceled one.
  const night = { ...rehearsal, id: 77, eventId: '99999999-2222-4333-8444-555555555555', date: '2099-12-28', is_recurring: false, recurrence_rule: undefined, parentEventId: rehearsal.eventId, movedFrom: '2099-12-26' } as EventData;

  it('357: a moved date says where it went, and opens it; the canceled one stays canceled', async () => {
    const onOpenEvent = vi.fn();
    showWith({ ...later, date: '2099-12-12' } as EventData, { isAdmin: true, onRestoreDate: vi.fn(), allEvents: [night], onOpenEvent });
    const list = await screen.findByTestId('ed-deleted-dates');
    expect(screen.getByRole('heading', { name: 'Canceled and moved dates' })).toBeTruthy();
    const [off, moved] = [...list.querySelectorAll('li')];
    expect(off.textContent).not.toMatch(/Moved/);
    expect(moved.textContent).toMatch(/Dec 26.*Moved to Mon, Dec 28/);
    fireEvent.click(screen.getByRole('button', { name: /Moved to Mon, Dec 28/ }));
    expect(onOpenEvent).toHaveBeenCalledWith(night.eventId);
  });

  it('357: with nothing but moved dates, the list is of moved dates', async () => {
    showWith({ ...later, date: '2099-12-12', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2099-12-26'] } } as EventData, { isAdmin: true, onRestoreDate: vi.fn(), allEvents: [night] });
    await screen.findByTestId('ed-deleted-dates');
    expect(screen.getByRole('heading', { name: 'Moved dates' })).toBeTruthy();
  });

  it('357: the old date opened from a notice says it was moved, not canceled', async () => {
    const onOpenEvent = vi.fn();
    showWith({ ...later, date: '2099-12-26' } as EventData, { isAdmin: false, allEvents: [night], onOpenEvent });
    const card = await screen.findByTestId('ed-date-cancelled');
    expect(card.textContent).toMatch(/Moved to Mon, Dec 28/);
    expect(screen.queryByText('This date was canceled')).toBeNull();
    expect(screen.queryByText('CANCELED')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Open Mon, Dec 28/ }));
    expect(onOpenEvent).toHaveBeenCalledWith(night.eventId);
  });

  it('357: the moved night says which date it took the place of', async () => {
    showWith(night, { isAdmin: false });
    expect((await screen.findByTestId('ed-moved-from')).textContent).toMatch(/Moved from Sat, Dec 26/);
    cleanup();
    showWith({ ...night, movedFrom: undefined } as EventData, { isAdmin: false });
    await screen.findByText('Weekly rehearsal');
    expect(screen.queryByTestId('ed-moved-from')).toBeNull();
  });

  it('minor 5: members see no deleted-dates list', async () => {
    showWith({ ...later, date: '2099-12-12' } as EventData, { isAdmin: false, onRestoreDate: vi.fn() });
    await screen.findByText('Weekly rehearsal');
    expect(screen.queryByTestId('ed-deleted-dates')).toBeNull();
  });

  it('minor 5: "Delete this date" offers Undo, and the detail restores through the app', () => {
    const start = appSource.indexOf('const handleEventDelete = async');
    const body = appSource.slice(start, appSource.indexOf('if (!selectedEvent.band_id)', start));
    expect(body).toMatch(/action: \{ label: t\('Undo'\), onClick: \(\) => handleRestoreDate\(deletedDay, seriesId\) \}/);
    expect(appSource).toMatch(/onRestoreDate=\{\(day\) => inItemBand\(selectedEvent\.band_id, "restore this date", \(\) => handleRestoreDate\(day\)\)\}/);
    expect(appSource).toMatch(/const handleRestoreDate = async[\s\S]{0,300}restoreRehearsalDate\(id, date\)/);
  });

  it('minor 2: "Only this date" sends the wizard\'s edits with the move and no second full update', () => {
    expect(appSource).toMatch(/moveRehearsalDateOnly\([\s\S]{0,300}fields: \{ \.\.\.row\.updates, \.\.\.movedMoney \} \}/);
    // Saved with the copy: nothing of the row is left to write after it.
    expect(appSource).toMatch(/row = \{ updates: \{\}, opened: \{\} \};\s*\}\s*\/\*\* The event as saved/);
  });
});
