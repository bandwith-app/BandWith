/**
 * Owner L2 (12-15): a member marks a day they can't make, in the Calendar's
 * day panel. The day shows crossed out with a "you're busy" legend, and the
 * band's free count for that day ("2 of 3 free") comes from the database
 * (bw_band_free_slots counts marked days, migration 248).
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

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
        upsert: (row: { user_id: string; day: string }) => {
          store.writes.push(`busy ${row.day}`);
          store.rows.push(row);
          return chain(() => ({ error: null }));
        },
        delete: () => ({
          eq: () => ({
            eq: (_k: string, day: string) => {
              store.writes.push(`free ${day}`);
              store.rows = store.rows.filter((r) => r.day !== day);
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
  store.rows = [];
  store.writes = [];
});

const now = new Date();
const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
const target = Math.min(now.getDate() + 1, last);
const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(target).padStart(2, '0')}`;
const dayName = new Date(now.getFullYear(), now.getMonth(), target).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

const renderCalendar = () =>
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
    />,
  );
const cell = () => screen.getAllByRole('button', { name: new RegExp(`^${dayName}`) }).find((b) => !(b as HTMLButtonElement).disabled)!;

describe("Calendar: a day you can't make", () => {
  it('the day panel shows the band count, and marking the day busy updates it', async () => {
    renderCalendar();
    fireEvent.click(cell());
    expect(await screen.findByText('3 of 3 free')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "I can't make this day" }));
    expect(await screen.findByText("You're busy")).toBeTruthy();
    expect(store.writes).toEqual([`busy ${ymd}`]);
    // Crossed out in the grid, with a legend entry.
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
});
