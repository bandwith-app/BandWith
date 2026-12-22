import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

// Owner L1 (Dec 15): "Schedule directly" and "Poll availability" are one
// flow that keeps what was typed. Band, pricing, songs and tasks
// come from mocks.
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
  const auth = { getUser: async () => ({ data: { user: account.id ? { id: account.id } : null } }) };
  return { supabase: new Proxy(chain, { get: (_t, prop) => (prop === 'auth' ? auth : chain[prop]) }) };
});
/** The signed-in account the wizard reads; null: not known yet. */
const account = vi.hoisted(() => ({ id: null as string | null }));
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
import { CreateEventModal } from '@/app/components/dashboard/CreateEventModal';
import { carryDraft } from '@/lib/rehearsalCarry';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('New rehearsal ↔ poll keeps what was typed', () => {
  it('Poll availability hands the poll the title, place, notes, day and times', async () => {
    const onOpenPollBuilder = vi.fn();
    render(
      <CreateEventModal initialType="rehearsal" initialDate="2099-12-04" onClose={vi.fn()} onCreate={vi.fn()} currentUserId="me" onOpenPollBuilder={onOpenPollBuilder} />,
    );
    fireEvent.change(await screen.findByLabelText('Rehearsal title (optional)'), { target: { value: 'Horn sectional' } });
    fireEvent.click(screen.getAllByText('Poll availability')[0]);
    expect(onOpenPollBuilder).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Horn sectional', date: '2099-12-04', start: '20:00', end: '22:00' }),
    );
  });

  // Audit of #760 (review M1): the page says it ends in 3 months, so the poll does too.
  it('a repeat whose end was left as offered goes to the poll with that end', async () => {
    const onOpenPollBuilder = vi.fn();
    const draft = carryDraft({ title: 'Horn sectional', date: '2099-12-04', recurrence: 'weekly' }, { userId: 'me', bandId: 'band-1' });
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={draft} onOpenPollBuilder={onOpenPollBuilder} />);
    await screen.findByLabelText('Rehearsal title (optional)');
    fireEvent.click(screen.getAllByText('Poll availability')[0]);
    expect(onOpenPollBuilder).toHaveBeenCalledWith(
      expect.objectContaining({ recurrence: 'weekly', seriesEnd: { mode: 'on', until: '2100-03-04' } }),
    );
  });

  it('back from the poll, the wizard opens on what the poll had', async () => {
    const draft = carryDraft(
      { title: 'Horn sectional', location: 'Brooklyn Rehearsal Lab', notes: 'Bring the charts', date: '2099-12-04', start: '19:00', end: '21:30' },
      { userId: 'me', bandId: 'band-1' },
    );
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={draft} />);
    expect(((await screen.findByLabelText('Rehearsal title (optional)')) as HTMLInputElement).value).toBe('Horn sectional');
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(((await screen.findByTestId('rehearsal-date')) as HTMLInputElement).value).toBe('2099-12-04');
    expect(screen.getByDisplayValue('Brooklyn Rehearsal Lab')).toBeTruthy();
  });

  it('nothing typed: no draft', () => {
    expect(carryDraft({}, { userId: 'me' })).toBeNull();
  });
});

describe('back from the poll, everything set comes back (Dec 20 feedback 104)', () => {
  it('people, songs, tasks, cost, repeat and session are in the draft', () => {
    const song = { id: 's1', title: 'Golden Hour', artist: '', duration: '3:30', priority: 'medium' as const, type: 'song' as const };
    const task = { id: 't1', text: 'Bring the new charts', type: 'bring' as const, assignedTo: ['all'], completed: false };
    const draft = carryDraft(
      {
        date: '2099-11-27',
        audienceIds: ['me', 'u2'],
        setlist: [song],
        tasks: [task],
        cost: { venueType: 'paid', showCost: true, totalCost: '40', splitMethod: 'equal' },
        recurrence: 'weekly',
        type: 'vocals',
      },
      { userId: 'me', bandId: 'band-1' },
    );
    expect(draft?.state.data).toMatchObject({
      date: '2099-11-27',
      audienceIds: ['me', 'u2'],
      setlist: [song],
      tasks: [task],
      venueType: 'paid',
      totalCost: '40',
      recurrence: 'weekly',
      type: 'vocals',
    });
  });
});

// Nobody picked (106): an empty list would mean the whole band.
describe('a rehearsal created with nobody picked', () => {
  const create = async () => {
    const onCreate = vi.fn(async () => true);
    const draft = carryDraft({ title: 'Just me', location: 'Brooklyn Rehearsal Lab', date: '2099-11-27', audienceNone: true }, { userId: 'me', bandId: 'band-1' });
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} draft={draft} />);
    for (let i = 0; i < 4 && !screen.queryByRole('button', { name: 'Create rehearsal' }); i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    return onCreate;
  };

  it('is for you alone, never the whole band', async () => {
    account.id = 'me';
    const onCreate = await create();
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect((onCreate.mock.calls[0] as unknown[])[0]).toMatchObject({ audienceIds: ['me'], audienceNone: true });
  });

  // R9: Create did nothing and said nothing.
  it('is not sent before the account is known, and says why', async () => {
    account.id = null;
    const onCreate = await create();
    expect((await screen.findByRole('alert')).textContent).toContain('Check your connection and try again.');
    expect(onCreate).not.toHaveBeenCalled();
  });
});
