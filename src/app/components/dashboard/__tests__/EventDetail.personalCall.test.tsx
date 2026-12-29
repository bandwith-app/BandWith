/**
 * Personal gig page: the time tiles (Dec 20 feedback 111).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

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
const share = vi.hoisted(() => ({
  read: vi.fn(),
  render: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));
vi.mock('@/lib/publicGig', async (orig) => ({ ...(await orig<typeof import('@/lib/publicGig')>()), readPublicGig: share.read }));
vi.mock('@/lib/shareCardRender', () => ({ renderShareCard: share.render, paintShareCard: vi.fn(async () => true), shareCardFileName: () => 'card.png' }));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useCalendarToken: () => ({ token: null, loading: false }),
  useEventCalendarToken: () => ({ token: null, loading: false }),
  useCalendarLinkReview: () => false,
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [{ id: 'band-1', name: 'Velvet Static' }] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn() }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

// Dec 20 feedback 111: a personal gig has no call-time field, so its page
// never shows "CALL TBD" for it; a call time it does have still shows.
const personal: EventData = {
  id: 1,
  eventId: '11111111-2222-4333-8444-555555555556',
  title: 'Vocal lesson',
  status: 'CONFIRMED',
  eventType: 'gig',
  date: '2099-12-12',
  time: '11:00',
  endTime: '12:00',
  location: 'Studio 4',
  price: '80',
  members: [],
  color: '#000',
} as EventData;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Event detail: personal gig times (111)', () => {
  it('no CALL tile with "TBD" for a call time never filled', async () => {
    render(<EventDetail event={personal} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-2" />);
    await screen.findAllByText('Vocal lesson');
    expect(screen.queryAllByText("CALL")).toHaveLength(0);
    expect(screen.getAllByText('START').length).toBeGreaterThan(0);
  });

  it('starts as every other event: the day in large dots first, then the name', async () => {
    render(<EventDetail event={personal} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-2" />);
    const name = await screen.findByRole('heading', { level: 1 });
    const day = name.closest('header')!.querySelector('[data-big-word]')!;
    expect(day.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a call time that exists still shows', async () => {
    render(<EventDetail event={{ ...personal, loadInTime: '10:30' } as EventData} onClose={vi.fn()} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-2" />);
    await screen.findAllByText('Vocal lesson');
    expect(screen.getAllByText('CALL').length).toBeGreaterThan(0);
  });
});

describe('Event detail: personal gig without a place (111, Dec 21 review)', () => {
  it('shows no "TBD" venue line and an "Add a place" button that opens the edit form', async () => {
    const onEdit = vi.fn();
    render(<EventDetail event={{ ...personal, location: '' } as EventData} onClose={vi.fn()} onEdit={onEdit} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-2" />);
    await screen.findAllByText('Vocal lesson');
    expect(screen.queryAllByText('TBD')).toHaveLength(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a place' })[0]);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('the details sheet has no "TBD" venue either, and offers Add a place', async () => {
    const onEdit = vi.fn();
    render(<EventDetail event={{ ...personal, location: '' } as EventData} onClose={vi.fn()} onEdit={onEdit} onEventUpdated={vi.fn()} onToast={vi.fn()} currentUserId="u-2" />);
    await screen.findAllByText('Vocal lesson');
    // The NOTES card opens the details sheet.
    const notes = screen.getAllByText('NOTES')[0].closest('section') as HTMLElement;
    fireEvent.click(notes.querySelector('button.bg-card') as HTMLElement);
    const label = await screen.findByText('Venue & location');
    const row = label.parentElement as HTMLElement;
    expect(row.textContent).not.toContain('TBD');
    expect(row.querySelector('button')?.textContent).toBe('Add a place');
  });
});

