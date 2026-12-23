import React from 'react';
import { flushSync } from 'react-dom';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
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
import { rememberGigLineup } from '@/lib/gigDefaultLineup';
import { getBandPricing } from '@/lib/services/pricing';

// Owner, Dec 15: a new gig starts from the band's usual lineup, not just you.
const roster = ['Leo M.', 'Marta C.', 'Jonah R.', 'Lena P.', 'Sam K.'].map((name, i) => ({
  id: i === 0 ? 'bm-me' : `bm-${i + 1}`,
  user_id: i === 0 ? 'me' : `u${i + 1}`,
  name,
  role: i === 0 ? 'admin' : 'member',
  fee: '250',
  initials: name.slice(0, 2).toUpperCase(),
  instrument: 'Guitar',
}));
// A draft from before any lineup was picked: the default applies.
const review = {
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step: 2,
    eventType: 'club',
    details: { title: 'Usual Lineup Night', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Blue Lantern' },
    titleManuallyEdited: true,
  },
};
let lastCreated: any = null;
const createdWith = async (musicians: number, afterPricing = false) => {
  const onCreate = vi.fn(async () => true);
  render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={review as any} currentUserId="me" bandMembers={roster} />);
  if (afterPricing) {
    await waitFor(() => expect(getBandPricing).toHaveBeenCalled(), { timeout: 5000 });
    // The price list itself, then its fees in the form (a bare flush raced it under load).
    await act(async () => { const runs = vi.mocked(getBandPricing).mock.results; await runs[runs.length - 1]?.value; });
  }
  // The core lineup comes with the price list: wait until the summary shows it (a fixed delay flaked on CI).
  // (Also in the next-step line once others are on it: any match will do.)
  await waitFor(() => expect(screen.getAllByText(new RegExp(`${musicians} musicians`)).length).toBeGreaterThan(0), { timeout: 5000 });
  fireEvent.click(screen.getByText('Create gig'));
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  lastCreated = (onCreate.mock.calls[0] as unknown[])[0];
  return (((onCreate.mock.calls[0] as unknown[])[0] as any).members as { memberId: string }[]).map(m => m.memberId);
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
// Here, not after: a gig just created remembers its lineup a moment later, and the next test started from it.
beforeEach(() => localStorage.clear());

describe('a new gig’s lineup', () => {
  it('is the band’s core lineup, not just you', async () => {
    expect(await createdWith(3)).toEqual(['bm-me', 'bm-2', 'bm-3']);
  });

  it('is the last gig’s lineup when there is one, and the next gig remembers it', async () => {
    rememberGigLineup('band-1', ['bm-2', 'bm-4']);
    expect(await createdWith(2)).toEqual(['bm-2', 'bm-4']);
    expect(JSON.parse(localStorage.getItem('bw-last-gig-lineup:band-1')!)).toEqual(['bm-2', 'bm-4']);
  });

  // Final audit #2: you were not on the last gig, so your fee is not in this one's total.
  it('the last gig’s lineup without you pays only who plays', async () => {
    rememberGigLineup('band-1', ['bm-2', 'bm-4']);
    expect(await createdWith(2, true)).toEqual(['bm-2', 'bm-4']);
    expect(lastCreated.details.pay).toBe('500');
    expect(lastCreated.members.map((m: { fee: string }) => m.fee)).toEqual(['250', '250']);
  });

  it('an untouched new gig still just closes once the usual lineup has arrived', async () => {
    const onClose = vi.fn();
    render(<CreateEventModal onClose={onClose} onCreate={vi.fn(async () => true)} currentUserId="me" bandMembers={roster} />);
    // The wizard opens on When & where: wait for the price list, which brings the core lineup.
    await waitFor(() => expect(getBandPricing).toHaveBeenCalled(), { timeout: 5000 });
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Close gig wizard' })[0]);
    expect(screen.queryByText('Save this gig as a draft?')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Dec 22: "Add a gig" from the quiet band email, over Live: Back on the empty form asked to save a draft (13 of 20
  // on a phone). The form drew again, for something else, between the lineup's arrival and its place in the form.
  it('also when the form draws again just as the usual lineup arrives', async () => {
    const onClose = vi.fn();
    let again = () => {};
    const Host = () => {
      const [n, set] = React.useState(0);
      again = () => set((v) => v + 1);
      return <CreateEventModal onClose={onClose} onCreate={vi.fn(async () => true)} currentUserId="me" bandMembers={roster} existingEvents={n ? [] : undefined} />;
    };
    const settings = await getBandPricing('band-1');
    // The form's answer to its prices, then the other draw, before React shows what the answer changed.
    vi.mocked(getBandPricing).mockImplementationOnce((() => ({
      then: (answer: (v: typeof settings) => void) => setTimeout(() => { answer(settings); flushSync(() => again()); }),
    })) as unknown as typeof getBandPricing);
    // No click under way: jsdom keeps the last test's, and React would draw both changes at once.
    vi.stubGlobal('event', undefined);
    render(<Host />);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close gig wizard' })[0]);
    expect(screen.queryByText('Save this gig as a draft?')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
