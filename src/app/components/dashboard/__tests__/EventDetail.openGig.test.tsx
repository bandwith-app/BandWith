/**
 * Review 4 M2: the balance sheet's deposit step "Open gig" on a gig page. The same id only
 * closes the sheet (this page is that gig); another id opens that gig. The sheet is a
 * stand-in here. Made-up gig and people (New York area).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent } from '@testing-library/react';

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
  setPaid: vi.fn(async () => true),
  markAllPaid: vi.fn(async () => true),
  confirmReceived: vi.fn(async () => true),
  closeUnconfirmed: vi.fn(async () => true),
  prefs: vi.fn(),
  notes: vi.fn(async (_ids: string[]) => ({ data: [] as Record<string, unknown>[], error: null, supported: true })),
  receiptsSupported: true,
  openExternal: vi.fn(),
  members: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/services/payouts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/payouts')>()),
  getEventPayoutPrefs: mocks.prefs,
  getPayoutNotes: (ids: string[]) => mocks.notes(ids),
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: mocks.openExternal }));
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
    paidSupported: true,
    payoutDetailsSupported: true,
    receiptsSupported: mocks.receiptsSupported,
    markAllPaid: mocks.markAllPaid,
    markingPaid: false,
    markError: null,
    reload: vi.fn(),
    setPaid: mocks.setPaid,
    settingPaid: null,
    confirmReceived: mocks.confirmReceived,
    confirming: false,
    closeUnconfirmed: mocks.closeUnconfirmed,
    closing: null,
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

vi.mock('@/app/components/event/QuoteSections', async (orig) => ({
  ...(await orig<typeof import('@/app/components/event/QuoteSections')>()),
  useLinkedQuote: () => ({
    quote: { id: 'q-1', status: 'ACCEPTED', clientName: 'Emma Parker', total: 3600, convertedToEventId: 'evt-a' },
    loading: false,
    error: null,
  }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: ({ open, onOpenGig }: { open: boolean; onOpenGig?: (id: string) => void }) =>
    open ? (
      <div role="dialog" aria-label="Request balance">
        <button type="button" onClick={() => onOpenGig?.('evt-a')}>
          Open this gig
        </button>
        <button type="button" onClick={() => onOpenGig?.('evt-b')}>
          Open another gig
        </button>
      </div>
    ) : null,
}));

import { EventDetail } from '../EventDetail';
import appSource from '../../../AuthenticatedApp.tsx?raw';
import detailSource from '../EventDetail.tsx?raw';
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Hudson Valley Wedding',
  status: 'CONFIRMED',
  eventType: 'wedding',
  date: '2026-12-26',
  time: '17:00',
  location: 'Glenwood Manor, Rhinebeck',
  venueName: 'Glenwood Manor',
  price: '3600',
  members: [],
  color: '#000',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('EventDetail: the balance sheet opens a gig (review 4 M2)', () => {
  it('the same id only closes the sheet', async () => {
    const onOpenEvent = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" onOpenEvent={onOpenEvent} />);
    fireEvent.click(screen.getAllByRole('button', { name: /FINAL BALANCE/ })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Open this gig' }));
    expect(screen.queryByRole('dialog', { name: 'Request balance' })).toBeNull();
    expect(onOpenEvent).not.toHaveBeenCalled();
  });

  it('another id opens that gig, and the sheet closes', async () => {
    const onOpenEvent = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" onOpenEvent={onOpenEvent} />);
    fireEvent.click(screen.getAllByRole('button', { name: /FINAL BALANCE/ })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Open another gig' }));
    expect(onOpenEvent).toHaveBeenCalledWith('evt-b');
    expect(screen.queryByRole('dialog', { name: 'Request balance' })).toBeNull();
  });
});

describe('Review 4 L1: AuthenticatedApp wiring (source)', () => {
  const app = appSource;
  const detail = detailSource;

  it('AuthenticatedApp passes onOpenEvent to the gig page', () => {
    // In front of the gig, so Back returns to it (walk 3 Q6); unsaved changes were asked about before the jump.
    expect(app).toMatch(/<EventDetail[\s\S]{0,3000}onOpenEvent=\{\(eventId\) => \{ void navigateToEvent\(eventId, null, undefined, \{ again: false, ask:/);
  });

  it('the sheet closes only after the unsaved-changes question lets the jump happen', () => {
    expect(detail).toMatch(/guardUnsaved\(\(\) => \{\s*setIsBalanceOpen\(false\);\s*onOpenEvent\(id\);/);
  });

  it('a jump from one open gig to another keeps what is beneath the first one: the stack returns there', () => {
    const fn = app.slice(app.indexOf('const navigateToEvent = useCallback'));
    const body = fn.slice(0, fn.indexOf('[refetchEvents, explainMissingEvent]'));
    expect(body).toContain('openAt(ev)');
    expect(body).not.toMatch(/setActiveTab\(|setSelectedChat\(null\)|setExpandedCard\(null\)/);
    // The second gig takes the first one's place; opened from another detail (a chat) it is in front of it.
    expect(app).toContain("from: (top) => (top.detail && top.detail.id !== 'event' ? 'detail' : 'list'),");
  });
});
