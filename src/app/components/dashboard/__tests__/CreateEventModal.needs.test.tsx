/**
 * 307 (owner, Dec 22): "What does this gig need?" in New gig. It starts from
 * the kind of gig (364), what is shown is what is saved, and nothing typed is
 * dropped without a tap.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import type { ReactNode } from 'react';

// Band, pricing, songs and tasks are mocks.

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
  getSetlistSongIds: vi.fn(async () => ({ data: {}, error: null })),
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
// A created residency remembers its lineup: each test starts with none.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

const residencyValue = { venue: 'Blue Lantern', venueAddress: null, venueCity: null, weekdays: [5], startTime: '21:00', endTime: '', from: '2026-12-19', untilMode: 'count', until: '', count: '6', selected: ['u-me'], fees: {}, nightFee: '600' };
vi.mock('@/app/components/residency/ResidencyForm', () => ({
  ResidencyForm: ({ initial, onChange, needs, notNeeded, onCreated }: { initial?: { venue: string } | null; onChange?: (v: unknown) => void; needs?: ReactNode; notNeeded?: string[] | null; onCreated: (c: unknown, lineup: string[], needsNotSaved?: boolean) => void }) => (
    <>
      <div data-testid="nights-need">{needs}</div>
      <span>The nights go without: {(notNeeded ?? []).join(', ')}</span>
      <button type="button" onClick={() => onCreated({ series_id: 's1', event_ids: ['n1'], nights: 1, first: '', last: '' }, ['u-me'], true)}>
        Made, not all saved
      </button>
      <span>Residency venue: {initial?.venue ?? 'none'}</span>
      <button type="button" onClick={() => onChange?.(residencyValue)}>
        Type the residency
      </button>
    </>
  ),
}));
const layout = vi.hoisted(() => ({ composer: false }));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: layout.composer, landscape: false }),
}));
vi.mock('@/app/components/event/rider/RiderStage', () => ({
  RiderStageContent: ({ state }: { state: { stage: unknown; save: (s: unknown) => Promise<boolean> } }) => (
    <>
      <span>Stage: {JSON.stringify(state.stage)}</span>
      <button type="button" onClick={() => void state.save({ dayOfShowContact: 'Dana Stage' })}>
        Set the day of show contact
      </button>
    </>
  ),
}));

import { knownNotNeeded, rememberNotNeeded } from '@/lib/gigNeeds';
import { CreateEventModal } from '../CreateEventModal';
import { runGuarded } from '@/lib/unsavedGuard';
import { CREATE_WIZARD_LAYOUT } from '@/lib/createWizardSteps';

const members = [
  { id: 'm1', user_id: 'u-me', name: 'Ada Admin', role: 'admin', fee: '0', initials: 'AA', instrument: 'Vocals' },
  { id: 'm2', user_id: 'u-leo', name: 'Leo Drums', role: 'member', fee: '200', initials: 'LD', instrument: 'Drums' },
];
const open = (extra: Record<string, unknown> = {}) => {
  const onClose = vi.fn();
  render(<CreateEventModal onClose={onClose} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" {...extra} />);
  return onClose;
};
// The client is in its own row, folded until tapped (2.0); beside the fields on a big screen.
const client = () => {
  const row = screen.queryByRole('button', { name: /^Client/ });
  if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
  return screen.getAllByPlaceholderText('e.g. Sarah Miller or Brooklyn Bowl')[0];
};
const saveDraft = () =>
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Save this gig as a draft?' })).getByRole('button', { name: 'Save draft' }));
const lastSaved = () => drafts.save.mock.calls[drafts.save.mock.calls.length - 1][0] as { state: Record<string, any> };

afterEach(() => {
  drafts.save.mockReset();
  drafts.del.mockReset();
  layout.composer = false;
  band.isAdmin = true;
});


const needs = () => {
  // Folded on a phone's one page (2.0): a tap opens it.
  const row = screen.queryByRole('button', { name: /^What this gig needs/ });
  if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
  return within(screen.getAllByTestId('gig-needs')[0]);
};
const chip = (name: string) => needs().getByRole('button', { name });
const isOn = (name: string) => chip(name).getAttribute('aria-pressed') === 'true';
const details = { title: 'Friday at Harbor Bar', clientName: 'Harbor Bar', date: '2099-12-01', startTime: '20:00', endTime: '23:00', venue: 'Harbor Bar' };
const draftOf = (state: Record<string, unknown> = {}) => ({
  id: 'd1', userId: 'u-me', bandId: 'band-1', title: 'x', savedAt: '2099-01-01T00:00:00Z',
  state: { step: 3, wizard: CREATE_WIZARD_LAYOUT, eventType: 'club', details, titleManuallyEdited: true, selectedMembers: [], memberFees: {}, ...state },
});
const create = async (extra: Record<string, unknown>) => {
  const onCreate = vi.fn(async (_data: Record<string, unknown>) => true);
  open({ onCreate, ...extra });
  await act(async () => void (await Promise.resolve()));
  const left = screen.queryAllByTestId('gig-needs-row').map((e) => e.textContent)[0] ?? null;
  fireEvent.click(screen.getAllByRole('button', { name: /^Create/ }).slice(-1)[0]);
  await waitFor(() => expect(onCreate).toHaveBeenCalled());
  return { data: onCreate.mock.calls[0][0], left };
};

describe('What does this gig need?', () => {
  it('a plain gig asks for neither; a wedding for both, unless one was tapped', () => {
    open();
    expect([isOn('Rider & stage'), isOn('Contract')]).toEqual([false, false]);
    const kind = (name: string) => {
      const row = screen.queryByRole('button', { name: /^Kind of gig/ });
      if (row?.getAttribute('aria-expanded') === 'false') fireEvent.click(row);
      fireEvent.click(screen.getAllByRole('button', { name })[0]);
    };
    kind('Wedding');
    expect([isOn('Rider & stage'), isOn('Contract')]).toEqual([true, true]);
    fireEvent.click(chip('Contract'));
    kind('Festival');
    expect([isOn('Rider & stage'), isOn('Contract')]).toEqual([true, false]);
  });

  it('a club gig: neither, said on its row and saved', async () => {
    const { data, left } = await create({ draft: draftOf() });
    expect(left).toBe('No rider, no contract');
    expect(data.notNeeded).toEqual(['rider', 'contract']);
  });

  it('what is turned on is kept for that kind', async () => {
    const { data, left } = await create({ draft: draftOf({ needsTapped: { contract: true } }) });
    expect(left).toBe('Contract');
    expect(data.notNeeded).toEqual(['rider']);
    expect(knownNotNeeded('band-1', 'club')).toEqual(['rider']);
    expect(knownNotNeeded('band-1', 'pub')).toEqual(['rider', 'contract']);
  });

  it('the draft keeps it once tapped, and a reload brings it back', async () => {
    open();
    fireEvent.click(chip('Contract'));
    await waitFor(() => expect(drafts.save).toHaveBeenCalled(), { timeout: 3000 });
    expect(lastSaved().state).toMatchObject({ notNeeded: ['rider'], needsTapped: { contract: true } });
    cleanup();
    open({ draft: { ...draftOf({ notNeeded: lastSaved().state.notNeeded, needsTapped: lastSaved().state.needsTapped, step: 0 }) } });
    expect([isOn('Rider & stage'), isOn('Contract')]).toEqual([false, true]);
  });

  it('a rider typed in the draft is never dropped by the kind of gig, only by a tap', async () => {
    layout.composer = true;
    rememberNotNeeded('band-1', 'club', ['rider']);
    const { data } = await create({ draft: draftOf({ riderStage: { dayOfShowContact: 'Dana Stage' } }) });
    expect(data.notNeeded).toEqual([]);
    expect(data._stage).toBeTruthy();
    cleanup();
    const off = await create({ draft: draftOf({ riderStage: { dayOfShowContact: 'Dana Stage' }, notNeeded: ['rider'] }) });
    expect(off.data.notNeeded).toEqual(['rider']);
    expect(off.data).not.toHaveProperty('_stage');
  });

  it('what the residency form was told is for its nights: a rider typed for one night stays', async () => {
    layout.composer = true;
    rememberNotNeeded('band-1', 'club', ['rider']);
    const onCreate = vi.fn(async (_data: Record<string, unknown>) => true);
    open({ onCreate, draft: draftOf({ step: 0, riderStage: { dayOfShowContact: 'Dana Stage' } }) });
    await act(async () => void (await Promise.resolve()));
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(within(screen.getByTestId('nights-need')).getByRole('button', { name: 'Contract' }));
    expect(screen.getByText('The nights go without: rider, contract')).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('residency-layer')).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
    fireEvent.click(screen.getAllByRole('button', { name: /^Create/ }).slice(-1)[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0].notNeeded).toEqual([]);
    expect(onCreate.mock.calls[0][0]._stage).toBeTruthy();
  });

  it('the nights are made but some were not saved: it says so, and where to do it', () => {
    const toasts: string[] = [];
    const hear = (e: Event) => void toasts.push((e as CustomEvent).detail.message);
    window.addEventListener('bw:toast', hear);
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Made, not all saved' }));
    window.removeEventListener('bw:toast', hear);
    expect(toasts).toEqual([expect.stringMatching(/^The nights are created, but what they don’t need wasn’t saved/)]);
  });

  it('members and rehearsals are not asked', () => {
    band.isAdmin = false;
    open();
    expect(screen.queryByTestId('gig-needs')).toBeNull();
    cleanup();
    band.isAdmin = true;
    open({ initialType: 'rehearsal' });
    expect(screen.queryByTestId('gig-needs')).toBeNull();
  });
});
