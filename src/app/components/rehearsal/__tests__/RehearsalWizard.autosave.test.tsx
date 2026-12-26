import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act, within, waitFor } from '@testing-library/react';

// New rehearsal keeps its draft by itself while it is typed, as New gig does: a reload, or the phone
// closing the app, lost it.
const band = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  // No signal: the server can't be asked who I am.
  const auth = { getUser: async () => ({ data: { user: null }, error: null }) };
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
import { carryDraft } from '@/lib/rehearsalCarry';
import type { EventDraft } from '@/lib/wizardDrafts';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const open = (extra: Record<string, unknown> = {}) => {
  const onClose = vi.fn();
  render(<CreateEventModal initialType="rehearsal" onClose={onClose} onCreate={vi.fn(async () => true)} currentUserId="me" {...extra} />);
  return onClose;
};
const type = async (value: string) => fireEvent.change(await screen.findByLabelText('Name'), { target: { value } });
const leaving = () => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const asked = () => screen.queryByRole('dialog', { name: 'Save this rehearsal as a draft?' });

describe('New rehearsal keeps a draft while typing', () => {
  it('a moment after typing, the draft is stored without asking, with no signal too', async () => {
    open();
    await type('Horn section run');
    await waitFor(() => expect(drafts.save).toHaveBeenCalled(), { timeout: 3000 });
    expect(drafts.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ userId: 'me', bandId: 'band-1', eventType: 'rehearsal', title: 'Horn section run', state: expect.objectContaining({ data: expect.objectContaining({ title: 'Horn section run' }) }) }),
    );
    expect(asked()).toBeNull();
  });

  it('a reload while typed: the browser asks, and the draft is stored at once', async () => {
    open();
    await type('Horn section run');
    expect(leaving()).toBe(true);
    expect(drafts.save).toHaveBeenCalledTimes(1);
  });

  it('untouched: no draft, no browser question', async () => {
    open();
    await screen.findByLabelText('Name');
    expect(leaving()).toBe(false);
    await new Promise((r) => setTimeout(r, 1000));
    expect(drafts.save).not.toHaveBeenCalled();
  });

  it('Discard: the draft goes, and nothing is kept after', async () => {
    const onClose = open();
    await type('Horn section run');
    leaving();
    const { id } = drafts.save.mock.calls[0][0] as EventDraft;
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    fireEvent.click(within((await screen.findByRole('dialog', { name: 'Save this rehearsal as a draft?' }))).getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
    expect(drafts.del).toHaveBeenLastCalledWith(id);
    drafts.save.mockClear();
    leaving();
    expect(drafts.save).not.toHaveBeenCalled();
  });

  it('typed and put back as it was: closes with no question and no draft left', async () => {
    const onClose = open();
    const before = ((await screen.findByLabelText('Name')) as HTMLInputElement).value;
    await type('Horn section run');
    leaving();
    const { id } = drafts.save.mock.calls[0][0] as EventDraft;
    await type(before);
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(asked()).toBeNull();
    expect(onClose).toHaveBeenCalled();
    expect(drafts.del).toHaveBeenCalledWith(id);
  });

  it('to the poll: it takes what was typed, no second copy in Drafts', async () => {
    const onOpenPollBuilder = vi.fn();
    open({ onOpenPollBuilder });
    await type('Horn section run');
    leaving();
    const { id } = drafts.save.mock.calls[0][0] as EventDraft;
    fireEvent.click(screen.getByTestId('rehearsal-ask-band'));
    expect(onOpenPollBuilder).toHaveBeenCalledWith(expect.objectContaining({ title: 'Horn section run' }));
    expect(drafts.del).toHaveBeenLastCalledWith(id);
  });

  it('back from the poll with what was typed: closing asks, it is in no draft yet', async () => {
    const onClose = open({ draft: carryDraft({ title: 'Horn section run', date: '2099-12-04' }, { userId: 'me', bandId: 'band-1' }) });
    await screen.findByLabelText('Name');
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(asked()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
