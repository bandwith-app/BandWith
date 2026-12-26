/**
 * Dec 20 feedback 24, 97, 98: New gig keeps its draft by itself while it is
 * typed (a reload finds it on Home), the browser asks before a reload, and
 * the tab bar asks first; the draft holds the rider & stage and the
 * residency being typed, and brings them back.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within, waitFor, act } from '@testing-library/react';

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
  ResidencyForm: ({ initial, onChange }: { initial?: { venue: string } | null; onChange?: (v: unknown) => void }) => (
    <>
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

describe('New gig keeps a draft while typing (24)', () => {
  it('a moment after typing, the draft is stored without asking', async () => {
    open();
    fireEvent.change(client(), { target: { value: 'Half typed gig' } });
    await waitFor(() => expect(drafts.save).toHaveBeenCalled(), { timeout: 3000 });
    expect(JSON.stringify(lastSaved().state)).toContain('Half typed gig');
    // With the wizard's layout, or it would open on another step (96).
    expect(lastSaved().state).toMatchObject({ step: 0, wizard: CREATE_WIZARD_LAYOUT });
  });

  it('a reload while typed: the browser asks, and the draft is stored at once', () => {
    open();
    fireEvent.change(client(), { target: { value: 'Half typed gig' } });
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(drafts.save).toHaveBeenCalled();
  });

  it('untouched: no draft, no browser question', async () => {
    open();
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    await new Promise((r) => setTimeout(r, 1000));
    expect(drafts.save).not.toHaveBeenCalled();
  });

  it('the tab bar (runGuarded) asks "Save this gig as a draft?" first', async () => {
    open();
    fireEvent.change(client(), { target: { value: 'Half typed gig' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(await screen.findByText('Save this gig as a draft?')).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
    saveDraft();
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('the draft holds the residency (98)', () => {
  it('typed in the residency only: leaving asks, and the draft carries it back', async () => {
    const onClose = open();
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Type the residency' }));
    fireEvent.click(within(screen.getByTestId('residency-layer')).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByTestId('residency-layer')).toBeNull());
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(await screen.findByText('Save this gig as a draft?')).toBeTruthy();
    saveDraft();
    expect(onClose).toHaveBeenCalled();
    const saved = lastSaved();
    expect(saved.state.residency).toMatchObject({ venue: 'Blue Lantern', nightFee: '600' });
    cleanup();
    open({ draft: { id: 'd1', userId: 'u-me', bandId: 'band-1', title: 'x', savedAt: '2026-12-20T00:00:00Z', state: saved.state } });
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    expect(screen.getByText('Residency venue: Blue Lantern')).toBeTruthy();
  });
});

describe('the draft holds the rider & stage (97)', () => {
  // Not the switch under "What does this gig need?" (307).
  const riderSection = () => screen.getAllByRole('button', { name: /Rider & stage/ }).filter((b) => !b.closest('[data-testid="gig-needs"]'))[0];
  it('only the rider edited: leaving asks; the draft stores it and brings it back', async () => {
    layout.composer = true;
    const onClose = open();
    fireEvent.click(riderSection());
    fireEvent.click(screen.getByRole('button', { name: 'Set the day of show contact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(await screen.findByText('Save this gig as a draft?')).toBeTruthy();
    saveDraft();
    expect(onClose).toHaveBeenCalled();
    const saved = lastSaved();
    expect(saved.state.riderStage).toEqual({ dayOfShowContact: 'Dana Stage' });
    cleanup();
    open({ draft: { id: 'd1', userId: 'u-me', bandId: 'band-1', title: 'x', savedAt: '2026-12-20T00:00:00Z', state: saved.state } });
    fireEvent.click(riderSection());
    expect(screen.getByText(/Dana Stage/)).toBeTruthy();
  });
});

describe('New gig on a tablet and a computer', () => {
  it('is the phone’s card of rows in columns: no numbered boxes, no count, one Create that says what is missing', () => {
    layout.composer = true;
    open();
    const composer = document.querySelector('[data-bw-composer]') as HTMLElement;
    const rows = within(composer).getByTestId('gig-rows');
    expect(within(rows).getByPlaceholderText('Venue or address')).toBeTruthy();
    expect(within(composer).getByTestId('gig-extras')).toBeTruthy();
    expect(within(composer).getByTestId('gig-date-needed')).toBeTruthy();
    expect(composer.textContent).not.toMatch(/of 5 ready/);
    expect(within(composer).getAllByRole('button', { name: 'Create gig' })).toHaveLength(1);
    expect(within(composer).getByRole('button', { name: 'Save draft' })).toBeTruthy();
  });
});

describe('the device can’t store the gig’s draft', () => {
  it('Save draft keeps the form open, says why, and the move does not go on; Discard still leaves', async () => {
    drafts.save.mockReturnValue(null);
    const onClose = open();
    fireEvent.change(client(), { target: { value: 'Half typed gig' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    await screen.findByText('Save this gig as a draft?');
    saveDraft();
    expect(await screen.findByText(/couldn’t keep the draft/)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect((client() as HTMLInputElement).value).toBe('Half typed gig');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Save this gig as a draft?' })).getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });
});
