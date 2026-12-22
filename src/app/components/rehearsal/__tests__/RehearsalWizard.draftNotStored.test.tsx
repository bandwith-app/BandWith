import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act, within } from '@testing-library/react';

// The device can't store the rehearsal's draft (full or blocked storage): "Save draft"
// closed the wizard anyway and what was typed was lost.
const band = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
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

import { RehearsalCreationWizard } from '../RehearsalCreationWizard';
import { runGuarded } from '@/lib/unsavedGuard';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('new rehearsal: the draft can’t be stored', () => {
  it('Save draft keeps the wizard open, says why, and the move does not go on', async () => {
    drafts.save.mockReturnValue(null);
    const onClose = vi.fn();
    render(<RehearsalCreationWizard onClose={onClose} onCreate={vi.fn()} />);
    const title = (await screen.findByLabelText('Rehearsal title (optional)')) as HTMLInputElement;
    fireEvent.change(title, { target: { value: 'New songs run-through' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    const q = await screen.findByRole('dialog', { name: 'Save this rehearsal as a draft?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Save draft' }));
    expect(await within(q).findByText(/couldn’t keep the draft/)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(title.value).toBe('New songs run-through');
  });
});
