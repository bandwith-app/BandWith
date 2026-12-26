/**
 * #760's browser run (Dec 21): a notification tapped while a new gig was being
 * saved got the question "Save this gig as a draft?", then the wizard closed
 * with it and the tap was lost. Now it waits: the gig saved, it opens; not
 * saved, the question comes.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act, waitFor } from '@testing-library/react';
import { AnimatePresence, motion } from 'motion/react';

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

const residency = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/services/residency', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/residency')>()),
  createResidency: residency.create,
}));

import { CreateEventModal } from '@/app/components/dashboard/CreateEventModal';
import { RehearsalCreationWizard } from '@/app/components/rehearsal/RehearsalCreationWizard';
import { carryDraft } from '@/lib/rehearsalCarry';
import { runGuarded } from '@/lib/unsavedGuard';
import { CREATE_WIZARD_LAYOUT } from '@/lib/createWizardSteps';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const members = [
  { id: 'm1', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '0', initials: 'LM', instrument: 'Vocals' },
  { id: 'm2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '200', initials: 'MC', instrument: 'Drums' },
];
const place = carryDraft({ title: 'Run-through', location: 'Brooklyn Rehearsal Lab', date: '2099-11-27', audienceNone: true }, { userId: 'me', bandId: 'band-1' });
const kinds = [
  { kind: 'gig', field: 'e.g. Sarah Miller or Brooklyn Bowl', create: /^create gig$/i, question: 'Save this gig as a draft?' },
  { kind: 'rehearsal', field: 'Name', create: /^create rehearsal$/i, question: 'Save this rehearsal as a draft?' },
] as const;

/** The gig's Client is a row that opens on a tap; the rehearsal's field is there at once. */
async function typeIn(k: (typeof kinds)[number], value: string) {
  if (k.kind === 'gig') fireEvent.click(await screen.findByRole('button', { name: /^Client/ }));
  const field = k.kind === 'gig' ? (await screen.findAllByPlaceholderText(k.field))[0] : await screen.findByLabelText(k.field);
  fireEvent.change(field, { target: { value } });
}

/** The app closes the wizard in the middle of the save, and it fades out. */
async function saving(k: (typeof kinds)[number]) {
  let answer: (ok: boolean) => void = () => {};
  const onCreate = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  const ui = (open: boolean) => (
    <AnimatePresence>
      {open && (
        <motion.div key="w" exit={{ opacity: 0, transition: { duration: 5 } }}>
          {k.kind === 'gig' ? (
            <CreateEventModal initialDate="2099-12-01" onClose={vi.fn()} onCreate={onCreate} bandMembers={members as never} currentUserId="me" />
          ) : (
            <RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} draft={place} />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
  const { rerender } = render(ui(true));
  await typeIn(k, 'Horn section run');
  for (let i = 0; i < 6 && !screen.queryByRole('button', { name: k.create }); i++) {
    fireEvent.click(screen.getAllByRole('button', { name: /^(continue|next)$/i })[0]);
    await act(async () => {});
  }
  fireEvent.click(screen.getAllByRole('button', { name: k.create })[0]);
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  return { close: () => rerender(ui(false)), answer: (ok: boolean) => act(async () => answer(ok)) };
}

describe.each(kinds)('a move made while a new $kind is being saved', (k) => {
  it('saved: no question, and the move goes on once the wizard closes', async () => {
    const s = await saving(k);
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    expect(screen.queryByRole('dialog', { name: k.question })).toBeNull();
    expect(go).not.toHaveBeenCalled();
    s.close();
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    await s.answer(true);
    expect(go).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('saved, and closed only a moment later: still no question, and it goes on', async () => {
    const s = await saving(k);
    const go = vi.fn();
    act(() => runGuarded(go));
    await s.answer(true);
    expect(screen.queryByRole('dialog', { name: k.question })).toBeNull();
    s.close();
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });

  it('not saved: the question comes, and Discard goes on', async () => {
    const s = await saving(k);
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.queryByRole('dialog', { name: k.question })).toBeNull();
    await s.answer(false);
    expect(await screen.findByRole('dialog', { name: k.question })).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^(Discard|Delete draft)$/ }));
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('a move made while a residency is being created', () => {
  const typed = {
    venue: 'Blue Lantern', venueAddress: null, venueCity: null, weekdays: [5], startTime: '21:00', endTime: '23:30',
    from: '2099-12-01', untilMode: 'count', until: '', count: '4', selected: ['me', 'u2'], fees: {}, nightFee: '600',
  };
  const open = async () => {
    let answer: (v: unknown) => void = () => {};
    residency.create.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const Page = () => {
      const [on, setOn] = React.useState(true);
      return (
        <AnimatePresence>
          {on && (
            <motion.div key="w" exit={{ opacity: 0, transition: { duration: 5 } }}>
              <CreateEventModal onClose={() => setOn(false)} onCreate={vi.fn()} bandMembers={members as never} currentUserId="me"
                draft={{ id: 'd1', userId: 'me', bandId: 'band-1', title: 'x', savedAt: '2026-12-20T00:00:00Z', state: { step: 0, wizard: CREATE_WIZARD_LAYOUT, residency: typed } } as never} />
            </motion.div>
          )}
        </AnimatePresence>
      );
    };
    render(<Page />);
    await typeIn(kinds[0], 'Dana');
    fireEvent.click(screen.getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create 4 nights' }));
    await waitFor(() => expect(residency.create).toHaveBeenCalledTimes(1));
    return (v: unknown) => act(async () => answer(v));
  };

  it('created: no draft question, and the move goes on once', async () => {
    const answer = await open();
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.queryByRole('dialog', { name: kinds[0].question })).toBeNull();
    await answer({ data: { series_id: 's1', event_ids: [], nights: 4, first: '2099-12-04', last: '2099-12-25' }, error: null });
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });

  it('refused: the question comes', async () => {
    const answer = await open();
    const go = vi.fn();
    act(() => runGuarded(go));
    await answer({ data: null, error: { message: 'no' } });
    expect(await screen.findByRole('dialog', { name: kinds[0].question })).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
  });
});
