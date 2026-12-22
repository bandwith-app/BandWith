/**
 * Dec 20 feedback 94/302: editing a gig asked on Close / Back only; the tab
 * bar, the menu or a notification (runGuarded) closed it with the changes
 * gone. Now they ask too; untouched, they go at once.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act as rtlAct, within as rtlWithin } from '@testing-library/react';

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
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

import { CreateEventModal } from '../CreateEventModal';

// Owner, Dec 15 ("Salvali davvero"): Estimated guests and Performance duration
// are saved (247). The duration starts from the start/end times, follows them
// until it is set by hand, and says so when it is longer than the evening.
const roster = [
  { id: 'bm-me', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '300', initials: 'LM', instrument: 'Vocals' },
  { id: 'bm-2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '250', initials: 'MC', instrument: 'Drums' },
];
const review = (details: Record<string, unknown> = {}) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step: 2,
    eventType: 'club',
    details: { title: 'Blue Lantern Night', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Blue Lantern', ...details },
    titleManuallyEdited: true,
    selectedMembers: ['bm-me'],
    memberFees: { 'bm-me': '300' },
  },
});
const openLogistics = () => fireEvent.click(screen.getByText('Logistics, guests & setting'));
import { runGuarded } from '@/lib/unsavedGuard';

const gig = { id: 3, eventId: 'evt-3', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club', date: '2099-11-13', time: '21:00', endTime: '23:30', location: 'Aurora Rooftop', price: '1200' };

describe('Edit gig and navigation (94, 302)', () => {
  it('untouched: runGuarded runs at once', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} editingEvent={gig} currentUserId="me" bandMembers={roster} />);
    const go = vi.fn();
    rtlAct(() => runGuarded(go));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('changed: runGuarded asks; Discard closes and goes on', async () => {
    const onClose = vi.fn();
    const onDismiss = vi.fn();
    render(<CreateEventModal onClose={onClose} onDismiss={onDismiss} onCreate={vi.fn()} editingEvent={gig} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByText('Band & compensation'));
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '90' } });
    const go = vi.fn();
    rtlAct(() => runGuarded(go));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(rtlWithin(q).getByRole('button', { name: 'Discard' }));
    // Discard closes without going back to the event; the move goes on.
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(go).toHaveBeenCalledTimes(1);
  });
});
