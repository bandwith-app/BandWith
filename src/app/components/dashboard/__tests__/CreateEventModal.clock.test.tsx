import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// Part U · U1.8, one clock per language: the gig wizard (gig-wizard-step1,
// ipad-gig-composer captures) shows its times on the English 12-hour clock.
// Band, pricing, songs and tasks come from mocks.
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

import { CreateEventModal } from '../CreateEventModal';

const gig = {
  id: 3,
  eventId: 'evt-3',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  eventType: 'club',
  date: '2099-11-13',
  time: '21:00',
  endTime: '23:30',
  location: 'The Loft',
  price: '1200',
  venueAddress: '212 Water St, Brooklyn',
  venueCity: 'Brooklyn',
  indoorOutdoor: 'outdoor',
};

describe('gig wizard clock', () => {
  it('English: start and end on the 12-hour clock', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={gig} currentUserId="me" />);
    const text = document.body.textContent || '';
    expect(text).toContain('9 PM');
    expect(text).toContain('11:30 PM');
    expect(text).not.toMatch(/\b21:00\b|\b23:30\b/);
  });
});
