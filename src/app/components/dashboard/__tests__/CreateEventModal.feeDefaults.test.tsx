import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, act } from '@testing-library/react';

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
  getBandPricing: vi.fn(async () => ({
    ...(await orig<typeof import('@/lib/services/pricing')>()).DEFAULT_BAND_PRICING,
    core_members_count: 3,
    core_member_rate: 400,
  })),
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
import { getBandPricing } from '@/lib/services/pricing';

/**
 * Final total audit #2 and #3: a gig's money in the wizard.
 * #3: a new gig's fees come from the band's price list once it has loaded
 * (never the built-in $250 it shows before), and a fee typed by hand stays,
 * an explicit 0 too.
 * #2: editing a gig without touching its money keeps the fee it was saved
 * with (a residency night pays the venue fee, whatever the musicians cost).
 * Made-up band (New York).
 */
// No one has a fee of their own: the band's rates apply.
const roster = ['Leo M.', 'Marta C.', 'Jonah R.', 'Lena P.', 'Sam K.'].map((name, i) => ({
  id: i === 0 ? 'bm-me' : `bm-${i + 1}`,
  user_id: i === 0 ? 'me' : `u${i + 1}`,
  name,
  role: i === 0 ? 'admin' : 'member',
  fee: '',
  initials: name.slice(0, 2).toUpperCase(),
  instrument: 'Guitar',
}));
// Wizard steps (Dec 20 feedback 96): 2 is Who and fees, 3 Check and create.
const draftAt = (step: number) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step,
    wizard: 4,
    eventType: 'club',
    details: { title: 'Hudson Room Night', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Hudson Room' },
    titleManuallyEdited: true,
  },
});
const pricingLoaded = async () => {
  await waitFor(() => expect(getBandPricing).toHaveBeenCalled(), { timeout: 5000 });
  await act(async () => { const runs = vi.mocked(getBandPricing).mock.results; await runs[runs.length - 1]?.value; });
  await waitFor(() => expect(screen.getAllByText(/3 musicians/).length).toBeGreaterThan(0), { timeout: 5000 });
};
const sentWith = async (onCreate: ReturnType<typeof vi.fn>, button: string) => {
  // From Who and fees, on to Check and create.
  if (!screen.queryByText(button)) fireEvent.click(screen.getAllByRole('button', { name: /^Next/ }).slice(-1)[0]);
  fireEvent.click(screen.getByText(button));
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  return (onCreate.mock.calls[0] as unknown[])[0] as { details: { pay: string }; members: { memberId: string; fee: string }[] };
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('a new gig’s fees (final total audit #3)', () => {
  it('everyone on the core lineup gets the band’s core rate, you too', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(3) as any} currentUserId="me" bandMembers={roster} />);
    await pricingLoaded();
    const sent = await sentWith(onCreate, 'Create gig');
    expect(sent.members.map((m) => [m.memberId, m.fee])).toEqual([['bm-me', '400'], ['bm-2', '400'], ['bm-3', '400']]);
    expect(sent.details.pay).toBe('1200');
  });

  it('a fee set to 0 by hand stays 0 when someone else joins', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(2) as any} currentUserId="me" bandMembers={roster} />);
    await pricingLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Fee for Marta C.' }), { target: { value: '0' } });
    const lena = screen.getAllByRole('checkbox').find((el) => /Lena P\./.test(el.textContent || ''))!;
    const calls = vi.mocked(getBandPricing).mock.calls.length;
    fireEvent.click(lena);
    // The new lineup runs the price list again: let it finish.
    await waitFor(() => expect(vi.mocked(getBandPricing).mock.calls.length).toBeGreaterThan(calls));
    await act(async () => { const runs = vi.mocked(getBandPricing).mock.results; await runs[runs.length - 1]?.value; });
    const sent = await sentWith(onCreate, 'Create gig');
    const fees = Object.fromEntries(sent.members.map((m) => [m.memberId, m.fee]));
    expect(fees['bm-2']).toBe('0');
    expect(fees['bm-me']).toBe('400');
  });
});

// Codex final F1: Solo then Duo again brings the musician back with the fee typed for them, not $0.
describe('a fee typed by hand survives a lineup preset (Codex final F1)', () => {
  it('Solo, then Duo: Marta comes back with her $325', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(2) as any} currentUserId="me" bandMembers={roster} />);
    await pricingLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Fee for Marta C.' }), { target: { value: '325' } });
    fireEvent.click(screen.getByRole('button', { name: 'Solo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Duo' }));
    const sent = await sentWith(onCreate, 'Create gig');
    expect(Object.fromEntries(sent.members.map((m) => [m.memberId, m.fee]))).toEqual({ 'bm-me': '400', 'bm-2': '325' });
  });
});

describe('editing a gig’s money (final total audit #2)', () => {
  // A residency night: the venue pays $350, the two musicians $200 each.
  const night = {
    id: 7,
    eventId: 'evt-night-2',
    title: 'Thursday Jazz at Hudson Room',
    status: 'CONFIRMED',
    eventType: 'club',
    date: '2099-11-12',
    time: '20:00',
    location: 'Hudson Room',
    price: '350',
    seriesId: 'series-1',
    memberUserIds: ['me', 'u2'],
    memberFeeMap: { me: '200', u2: '200' },
  };

  it('saving an edit that leaves the fees alone keeps the $350 venue fee', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={night as any} currentUserId="me" bandMembers={roster} />);
    const sent = await sentWith(onCreate, 'Save changes');
    expect(sent.details.pay).toBe('350');
    expect(sent.members.map((m) => m.fee)).toEqual(['200', '200']);
  });

  it('a musician’s fee changed by hand still recomputes the total', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={night as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByText('Band & compensation'));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Fee for Marta C.' }), { target: { value: '250' } });
    const sent = await sentWith(onCreate, 'Save changes');
    expect(sent.details.pay).toBe('450');
  });

  // Urgent 12-20 #71: every fee at 0 said "Event updated!" and saved the old fee again.
  it('every fee brought to 0 saves 0, not the old $350', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} editingEvent={night as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByText('Band & compensation'));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Fee for Leo M.' }), { target: { value: '0' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Fee for Marta C.' }), { target: { value: '0' } });
    const sent = await sentWith(onCreate, 'Save changes');
    expect(sent.details.pay).toBe('0');
  });
});
