/**
 * Owner L2 (12-15): a member marks a day they can't make, in the Calendar's
 * day panel. The day shows crossed out with a "you're busy" legend, and the
 * band's free count for that day ("2 of 3 free") comes from the database
 * (bw_band_free_slots counts marked days, migration 248).
 */
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

// The band context ("Who's free" needs the band's members); none by default.
const bandCtx = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => bandCtx.value }));

// member_busy_days as a list; the free count drops by one per marked day.
const store = vi.hoisted(() => ({ rows: [] as { user_id: string; day: string }[], writes: [] as string[] }));
vi.mock('@/lib/supabase', () => {
  const chain = (result: () => unknown) => {
    const c: any = new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' ? (ok: any, ko: any) => Promise.resolve(result()).then(ok, ko) : c),
      apply: () => c,
    });
    return c;
  };
  return {
    supabase: {
      from: () => ({
        select: () => chain(() => ({ data: store.rows.slice(), error: null })),
        upsert: (rows: { user_id: string; day: string }[]) => {
          store.writes.push(`busy ${rows.map((r) => r.day)}`);
          store.rows.push(...rows);
          return chain(() => ({ error: null }));
        },
        delete: () => ({
          eq: () => ({
            in: (_k: string, days: string[]) => {
              store.writes.push(`free ${days}`);
              store.rows = store.rows.filter((r) => !days.includes(r.day));
              return chain(() => ({ error: null }));
            },
          }),
        }),
      }),
    },
  };
});
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  fetchBandFreeSlots: vi.fn(async ({ from }: { from: string }) => [
    { day: from, slotStart: null, free: 3 - store.rows.filter((r) => r.day === from).length, total: 3 },
  ]),
}));

import { EventsView } from '../EventsView';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  bandCtx.value = undefined;
  store.rows = [];
  store.writes = [];
});

const now = new Date();
const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
const target = Math.min(now.getDate() + 1, last);
const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(target).padStart(2, '0')}`;
const dayName = new Date(now.getFullYear(), now.getMonth(), target).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

const renderCalendar = (more: Partial<React.ComponentProps<typeof EventsView>> = {}) =>
  render(
    <EventsView
      eventFilter="ALL"
      setEventFilter={() => {}}
      eventSearch=""
      setEventSearch={() => {}}
      eventView="calendar"
      groupedEvents={[]}
      allEvents={[]}
      rawEvents={[]}
      onEventClick={() => {}}
      bands={[{ id: 'b1', name: 'Hudson Line' }]}
      currentUserId="me"
      onShowToast={() => {}}
      {...more}
    />,
  );
beforeEach(() => {
  // The month is open, as this person left it (App 2.0: it opens on the week).
  localStorage.setItem('bw-calendar-month-open', '1');
});
const cell = () => screen.getAllByRole('button', { name: new RegExp(`^${dayName}`) }).find((b) => !(b as HTMLButtonElement).disabled)!;

describe("Calendar: a day you can't make", () => {
  it('the day panel shows the band count, and marking the day busy updates it', async () => {
    renderCalendar();
    fireEvent.click(cell());
    expect(await screen.findByText('3 of 3 free')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "I can't make this day" }));
    expect(await screen.findByText("You're busy")).toBeTruthy();
    expect(store.writes).toEqual([`busy ${ymd}`]);
    // Crossed out in the days, with a legend entry under the open month.
    expect(cell().getAttribute('aria-label')).toMatch(/you're busy/);
    expect(screen.getByTestId('legend-busy')).toBeTruthy();
    // Taking it back.
    fireEvent.click(screen.getByRole('button', { name: "I'm free after all" }));
    await waitFor(() => expect(screen.getByText('3 of 3 free')).toBeTruthy());
    expect(store.writes).toEqual([`busy ${ymd}`, `free ${ymd}`]);
  });

  it('a day marked before shows as busy when the Calendar opens', async () => {
    store.rows = [{ user_id: 'me', day: ymd }];
    renderCalendar();
    await waitFor(() => expect(cell().getAttribute('aria-label')).toMatch(/you're busy/));
  });

  it('a busy day you selected keeps its selection ring', async () => {
    store.rows = [{ user_id: 'me', day: ymd }];
    renderCalendar();
    await waitFor(() => expect(cell().getAttribute('aria-label')).toMatch(/you're busy/));
    fireEvent.click(cell());
    await screen.findByText("You're busy");
    // The busy outline is an inline box-shadow; it must not wipe out the ring (also a box-shadow).
    expect(cell().style.boxShadow).toBe('');
  });

  it("Who's free: opens the band's member × day grid (owner L3)", async () => {
    const member = (user_id: string, full_name: string) => ({ user_id, is_active: true, profile: { full_name, email: `${user_id}@example.com` } });
    bandCtx.value = { bands: [{ id: 'b1', name: 'Hudson Line', members: [member('me', 'Sam Ortiz'), member('a', 'Alex Rivera'), member('b', 'Bea Kim')] }] };
    renderCalendar();
    fireEvent.click(screen.getByRole('button', { name: "Check who's free" }));
    const grid = await screen.findByTestId('who-is-free');
    expect(grid.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  // Final total audit 12-18 #11: the Gigs filter hides rehearsals from the grid, never from
  // Who's free: a member at a rehearsal is not free that day.
  it("Who's free counts events the calendar filter hides", async () => {
    const member = (user_id: string, full_name: string) => ({ user_id, is_active: true, profile: { full_name, email: `${user_id}@example.com` } });
    bandCtx.value = { bands: [{ id: 'b1', name: 'Hudson Line', members: [member('me', 'Sam Ortiz'), member('a', 'Alex Rivera')] }] };
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const rehearsal = { id: 41, eventId: 'r1', band_id: 'b1', title: 'Weekly rehearsal', status: 'REHEARSAL', eventType: 'rehearsal', date: today, time: '19:00', location: 'Studio', price: '0', members: [], bookedUserIds: ['a'] } as any;
    render(
      <EventsView
        eventFilter="GIGS"
        setEventFilter={() => {}}
        eventSearch=""
        setEventSearch={() => {}}
        eventView="calendar"
        groupedEvents={[]}
        allEvents={[]}
        rawEvents={[rehearsal]}
        onEventClick={() => {}}
        bands={[{ id: 'b1', name: 'Hudson Line' }]}
        currentUserId="me"
        onShowToast={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: "Check who's free" }));
    await screen.findByTestId('who-is-free');
    const label = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    expect(screen.getByLabelText(new RegExp(`^Alex[^,]*, ${label}: Rehearsal`))).toBeTruthy();
  });

  it("Who's free opens on the band open in the app, also with All bands", async () => {
    const member = (user_id: string, full_name: string) => ({ user_id, is_active: true, profile: { full_name, email: `${user_id}@example.com` } });
    const bands = [
      { id: 'b1', name: 'Hudson Line', members: [member('me', 'Sam Ortiz'), member('a', 'Alex Rivera')] },
      { id: 'b2', name: 'Late Shift', members: [member('me', 'Sam Ortiz'), member('c', 'Cleo Park')] },
    ];
    bandCtx.value = { bands, selectedBand: bands[1] };
    render(
      <EventsView
        eventFilter="ALL"
        setEventFilter={() => {}}
        eventSearch=""
        setEventSearch={() => {}}
        eventView="calendar"
        groupedEvents={[]}
        allEvents={[]}
        rawEvents={[]}
        onEventClick={() => {}}
        bands={bands.map(({ id, name }) => ({ id, name }))}
        currentUserId="me"
        onShowToast={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: "Check who's free" }));
    const grid = await screen.findByTestId('who-is-free');
    expect(grid.textContent).toContain('Cleo');
    expect(grid.textContent).not.toContain('Alex');
  });

  it("Who's free is not offered without band members to compare", () => {
    renderCalendar();
    expect(screen.queryByRole('button', { name: "Check who's free" })).toBeNull();
  });

  // Walk C2: "your band sees you can't make it" was said on a day I had said yes to, and I stayed on.
  it('never says the band was told; with the app around it, hands it the day', async () => {
    const onShowToast = vi.fn();
    const onMarkedBusy = vi.fn();
    renderCalendar({ onShowToast });
    fireEvent.click(cell());
    fireEvent.click(await screen.findByRole('button', { name: "I can't make this day" }));
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith('Marked busy. No one is notified: your bands see it in “Check who’s free”.', 'success'));
    cleanup();
    store.rows = [];
    onShowToast.mockClear();
    renderCalendar({ onShowToast, onMarkedBusy });
    fireEvent.click(cell());
    fireEvent.click(await screen.findByRole('button', { name: "I can't make this day" }));
    await waitFor(() => expect(onMarkedBusy).toHaveBeenCalledWith([ymd]));
    expect(onShowToast).not.toHaveBeenCalled();
  });

  // Walk C7: nothing on the month said a day with a date on it was marked.
  it('a marked day shows it with dates on it too, and leads to a time away', async () => {
    store.rows = [{ user_id: 'me', day: ymd }];
    const gig = { id: 7, eventId: 'g', band_id: 'b1', title: 'Winter Ball', status: 'CONFIRMED', date: ymd, time: '20:00', location: '', price: '', members: [] } as never;
    const onAway = vi.fn();
    renderCalendar({ allEvents: [gig], rawEvents: [gig], onAway });
    await waitFor(() => expect(cell().getAttribute('aria-label')).toMatch(/1 event.*you're busy/));
    expect(cell().style.textDecoration).toMatch(/line-through/);
    fireEvent.click(cell());
    expect((await screen.findByTestId('day-picker')).textContent).toMatch(/1 event · You're busy/);
    fireEvent.click(screen.getByRole('button', { name: 'Away for longer' }));
    expect(onAway).toHaveBeenCalledWith(ymd);
  });
});
