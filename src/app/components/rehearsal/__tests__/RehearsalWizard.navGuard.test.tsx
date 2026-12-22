import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, within, act } from '@testing-library/react';

// Dec 20 feedback 302: "+ › New gig" (or the tab bar, through runGuarded)
// over a typed new rehearsal asks first; untouched, it goes at once.
const band = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  // Signed in: drafts (and their leave question) are on.
  const auth = { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) };
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : prop === 'auth' ? auth : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  getSetlistSongIds: vi.fn(async () => ({ data: [], error: null })),
}));
// The date field as a plain input showing its value.
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value }: { id?: string; value?: string }) => <input id={id} data-testid={id} value={value || ''} readOnly />,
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

import { CreateEventModal } from '@/app/components/dashboard/CreateEventModal';
import { runGuarded } from '@/lib/unsavedGuard';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const open = () => {
  const onClose = vi.fn();
  render(<CreateEventModal initialType="rehearsal" onClose={onClose} onCreate={vi.fn(async () => true)} currentUserId="me" />);
  return onClose;
};

describe('New rehearsal and navigation (302)', () => {
  it('untouched: runGuarded runs at once', () => {
    open();
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('typed: runGuarded asks "Save this rehearsal as a draft?"; Discard closes and goes on', async () => {
    const onClose = open();
    fireEvent.change((await screen.findAllByPlaceholderText('e.g. New setlist run-through'))[0], { target: { value: 'Horn section run' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    const q = await screen.findByRole('dialog', { name: 'Save this rehearsal as a draft?' });
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('typed: Keep editing stays, and the navigation does not happen', async () => {
    const onClose = open();
    fireEvent.change((await screen.findAllByPlaceholderText('e.g. New setlist run-through'))[0], { target: { value: 'Horn section run' } });
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    const q = await screen.findByRole('dialog', { name: 'Save this rehearsal as a draft?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
