import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, within } from '@testing-library/react';

// Dec 26, the final look: a gig not confirmed yet has one name everywhere, and one lime at a time.
const rows = vi.hoisted(() => ({
  'sl-a': [{ song: { title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m' } }],
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = (over: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: 'evt-a',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'The Loft, Brooklyn',
  price: '2400',
  members: [],
  color: '#000',
  ...over,
});

afterEach(cleanup);

const base = { onClose: vi.fn(), isAdmin: false, currentUserId: 'u-1', onAccept: vi.fn(async () => {}), onDecline: vi.fn(async () => {}) };

const possible = (over: Partial<EventData> = {}) => ev({ eventType: 'quote', status: 'QUOTE', ...over });
const lime = () => [...document.querySelectorAll('button[data-variant="primary"]')].map((b) => b.textContent);

describe('A possible gig on its own page', () => {
  it('is "Possible gig" first; where its quote stands comes after', () => {
    render(<EventDetail {...base} isAdmin event={possible()} userResponse="accepted" />);
    const name = screen.getAllByText('Possible gig')[0];
    const stands = screen.getAllByText('Quote not sent yet')[0];
    expect(name.compareDocumentPosition(stands) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('DRAFT')).toBeNull();
  });

  it('a quote the client opened says so', () => {
    render(<EventDetail {...base} isAdmin event={possible({ quoteStatus: 'viewed' })} userResponse="accepted" />);
    expect(screen.getAllByText('Possible gig').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Quote opened').length).toBeGreaterThan(0);
  });

  it('my answer still missing: "I\'m free" is the lime one, Confirm is outlined', () => {
    render(<EventDetail {...base} isAdmin event={possible()} userResponse="pending" />);
    expect(within(screen.getByTestId('ed-answer-bar')).getByRole('button', { name: "I'm free" })).toBeTruthy();
    expect(lime()).toEqual(["I'm free"]);
    expect(screen.getByRole('button', { name: 'CONFIRM AS GIG' }).getAttribute('data-variant')).toBe('outline');
  });

  it('once I answered, Confirm is the lime one', () => {
    render(<EventDetail {...base} isAdmin event={possible()} userResponse="accepted" />);
    expect(lime()).toEqual(['CONFIRM AS GIG']);
  });
});
