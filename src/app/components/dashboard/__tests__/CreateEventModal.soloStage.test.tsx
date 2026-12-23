import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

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
vi.mock('@/lib/services/bandStage', async (orig) => {
  const { starterStage } = await import('@/lib/stagePlot');
  const six = ['Vocals', 'Drums', 'Bass', 'Guitar', 'Keys', 'Sax'].map((instrument, i) => ({ name: `P${i}`, instrument }));
  return {
    ...(await orig<typeof import('@/lib/services/bandStage')>()),
    getBandStage: vi.fn(async () => ({ data: { stage: starterStage(six) }, available: true, error: null })),
    getBandTerms: vi.fn(async () => ({ data: '', error: null })),
  };
});
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

import { CreateEventModal } from '../CreateEventModal';
import { playersOf } from '@/lib/stagePlot';

// Owner, Dec 15: a solo gig must not get the band's full stage. The database
// copies the band rider into every new gig (208), so the wizard saves the
// solo's own setup over it.
const roster = [
  { id: 'bm-me', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '300', initials: 'LM', instrument: 'Vocals' },
  { id: 'bm-2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '250', initials: 'MC', instrument: 'Drums' },
  { id: 'bm-3', user_id: 'u3', name: 'Jonah R.', role: 'member', fee: '250', initials: 'JR', instrument: 'Bass' },
];
const review = (selectedMembers: string[], state: Record<string, unknown> = {}) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step: 2,
    eventType: 'club',
    details: { title: 'Solo Night', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Blue Lantern' },
    titleManuallyEdited: true,
    selectedMembers,
    memberFees: Object.fromEntries(selectedMembers.map(id => [id, '300'])),
    ...state,
  },
});
afterEach(() => cleanup());

const create = async (members: string[], state: Record<string, unknown> = {}) => {
  const onCreate = vi.fn(async () => true);
  render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={review(members, state) as any} currentUserId="me" bandMembers={roster} />);
  // The band rider loads first.
  await new Promise(r => setTimeout(r, 50));
  fireEvent.click(screen.getByText('Create gig'));
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  return (onCreate.mock.calls[0] as unknown[])[0] as any;
};

describe('a solo gig’s stage', () => {
  it('is the musician’s own setup, saved over the band rider’s copy', async () => {
    const data = await create(['bm-me']);
    expect(data._stage).toBeTruthy();
    expect(playersOf(data._stage.plots[0])).toHaveLength(1);
    expect(data._createRider).toBe(false);
  });

  it('a band lineup keeps the band rider (nothing sent)', async () => {
    const data = await create(['bm-me', 'bm-2', 'bm-3']);
    expect(data._stage).toBeUndefined();
  });

  // 307: the database copies the band's plot into this gig too, so Rider & stage
  // brought back later would show the whole band.
  it('is saved also with Rider & stage off, without a rider', async () => {
    const data = await create(['bm-me'], { notNeeded: ['rider'] });
    expect(data.notNeeded).toEqual(['rider']);
    expect(playersOf(data._stage.plots[0])).toHaveLength(1);
    expect(data._createRider).toBe(false);
  });

  it('with Rider & stage off, what was typed in it stays out: the solo setup goes in', async () => {
    const data = await create(['bm-me'], { notNeeded: ['rider'], riderStage: { dayOfShowContact: 'Dana Stage' }, riderWanted: true });
    expect(playersOf(data._stage.plots[0])).toHaveLength(1);
    expect(data._stage.dayOfShowContact).not.toBe('Dana Stage');
    expect(data._createRider).toBe(false);
  });

  it('a band lineup with Rider & stage off sends nothing', async () => {
    const data = await create(['bm-me', 'bm-2', 'bm-3'], { notNeeded: ['rider'] });
    expect(data).not.toHaveProperty('_stage');
  });
});
