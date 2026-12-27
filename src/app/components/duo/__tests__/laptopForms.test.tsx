/**
 * Dec 26: on the Duo as a laptop a form kept only its title on the upright half and its fields on the
 * flat one, some of them past its edge. Now the title comes with the form's first things, the fields
 * that follow lie on the Deck (as Band details, IdentityHub.removeLogo.test.tsx). Any other pose: one column.
 * What is over the fold is to read, never a field: the hinge moved while typing made the field again in the other
 * half, and the keyboard went away.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => pose.laptop }));
vi.mock('@/lib/AuthContext', () => {
  const auth = { user: { id: 'me', email: 'leo@example.com' }, profile: { id: 'me', full_name: 'Leo M.', phone: '', instrument: 'guitar', bio: '' }, refreshProfile: vi.fn(async () => {}) };
  return { useAuth: () => auth, useOptionalAuth: () => auth };
});
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn() }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({}) }, isDemoMode: false }));
vi.mock('@/lib/avatarUpload', () => ({ uploadAvatar: vi.fn() }));
vi.mock('@/lib/services/bands', () => ({ createBand: vi.fn() }));
vi.mock('@/lib/services/events', () => ({ createPersonalGig: vi.fn(), updatePersonalGig: vi.fn() }));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => <input aria-label="Venue" /> }));
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: [], error: null })),
  listLinkableEvents: vi.fn(async () => []),
  linkedGigDates: vi.fn(async () => ({})),
  linkedGig: vi.fn(async () => null),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
vi.mock('@/lib/services/contractStart', () => ({ quoteTermsByGig: vi.fn(async () => ({})) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EditProfileModal } from '@/app/components/profile/EditProfileModal';
import { CreateBandModal } from '@/app/components/profile/CreateBandModal';
import { PersonalGigModal } from '@/app/components/modals/PersonalGigModal';
import { ContractsView } from '@/app/views/ContractsView';
import { listContracts, listLinkableEvents } from '@/lib/services/contracts';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  pose.laptop = false;
});

/** The two halves: what holds the Display, and the rest. */
const halves = () => {
  const [display, ...deck] = [...[...document.querySelectorAll<HTMLElement>('.bw-fold-form')].slice(-1)[0].children] as HTMLElement[];
  return { display: within(display), deck: deck.map((d) => d.textContent + [...d.querySelectorAll('input, textarea')].map((i) => (i as HTMLInputElement).labels?.[0]?.textContent ?? '').join(' ')).join(' ') };
};

describe.each([true, false])('as a laptop: %s', (laptop) => {
  beforeEach(() => { pose.laptop = laptop; });

  it('Edit profile: the picture with the title, the fields below', () => {
    render(<EditProfileModal isOpen onClose={() => {}} />);
    const { display, deck } = halves();
    expect(display.getByRole('heading', { name: 'Edit profile' })).toBeTruthy();
    expect(!!display.queryByText('leo@example.com')).toBe(laptop);
    expect(display.queryByRole('textbox')).toBeNull();
    expect(deck).toContain('Full name');
    expect(display.queryByLabelText(/Full name/)).toBeNull();
  });

  it('New band: the name as it is typed with the title, the fields below', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    const { display, deck } = halves();
    expect(display.getByRole('heading', { name: 'New band' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Band name/), { target: { value: 'The Hudson Line' } });
    expect(!!display.queryByText('The Hudson Line')).toBe(laptop);
    expect(screen.getAllByRole('button', { name: /Guitar/ })).toHaveLength(1);
    expect(deck).toContain('Band name');
  });

  it('Personal gig: the gig as it will be saved, with what is typed', () => {
    render(<PersonalGigModal isOpen onClose={() => {}} userId="u1" initialData={null} />);
    fireEvent.change(screen.getByPlaceholderText('e.g. Solo acoustic set @ The Blue Room'), { target: { value: 'Vocal lesson' } });
    const { display } = halves();
    expect(!!display.queryByText('Vocal lesson')).toBe(laptop);
    expect(screen.getAllByText(/Only you can see it/)).toHaveLength(1);
    expect(!!display.queryByText(/Only you can see it/)).toBe(laptop);
  });

  it('a new document: the page so far with the heading, title, client and text below', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'New contract' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Blank document' }));
    await screen.findByTestId('contract-form');
    fireEvent.change(screen.getByLabelText(/^Document title/), { target: { value: 'Stage hire' } });
    fireEvent.change(screen.getByLabelText(/^Client \/ venue/), { target: { value: 'Cedar Hall' } });
    const { display, deck } = halves();
    expect(!!display.queryByText('Stage hire')).toBe(laptop);
    expect(display.queryByRole('textbox')).toBeNull();
    for (const field of ['Document title', 'Client / venue', 'Notes & terms']) expect(deck).toContain(field);
  });

  it('Which gig is it for?: the ways without a gig with the question, the gigs below', async () => {
    vi.mocked(listLinkableEvents).mockResolvedValue([{ id: 'g1', title: 'Hudson Valley Wedding', event_date: '2027-01-16', client_name: null, client_email: null, venue_name: null }] as never);
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'New contract' }))[0]);
    await screen.findByRole('button', { name: /Hudson Valley Wedding/ });
    const { display, deck } = halves();
    expect(display.getByRole('heading', { name: 'Which gig is it for?' })).toBeTruthy();
    for (const name of ['Without a gig', 'Rider', 'Blank document']) {
      expect(!!display.queryByRole('button', { name })).toBe(laptop);
      expect(screen.getAllByRole('button', { name })).toHaveLength(1);
    }
    expect(deck).toContain('Hudson Valley Wedding');
  });
});

describe('the hinge moved while typing: the same field, still typed in', () => {
  /** Typed in, then the pose there and back. */
  const kept = (field: HTMLElement, again: () => void) => {
    act(() => field.focus());
    for (const laptop of [true, false, true, false]) {
      pose.laptop = laptop;
      again();
      expect(field.isConnected).toBe(true);
      expect(document.activeElement).toBe(field);
    }
  };

  it.each([
    ['Edit profile', () => <EditProfileModal isOpen onClose={() => {}} />],
    ['New band', () => <CreateBandModal isOpen onClose={() => {}} />],
  ])('an instrument of their own: %s', (_name, page) => {
    pose.laptop = false;
    const { rerender } = render(page());
    fireEvent.click(screen.getByRole('button', { name: /^Other/ }));
    const field = screen.getByPlaceholderText(/instrument/i);
    fireEvent.change(field, { target: { value: 'Banjo' } });
    kept(field, () => rerender(page()));
  });

  it('a blank document’s title, client and email', async () => {
    pose.laptop = false;
    const page = () => <ContractsView onBack={() => {}} bandId="b-1" />;
    const { rerender } = render(page());
    fireEvent.click((await screen.findAllByRole('button', { name: 'New contract' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Blank document' }));
    await screen.findByTestId('contract-form');
    for (const label of [/^Document title/, /^Client \/ venue/, /^Client email/]) kept(screen.getByLabelText(label), () => rerender(page()));
  });
});

describe('a contract made a rider, in its Details', () => {
  it.each([true, false])('nothing above Details comes or goes (as a laptop: %s)', async (laptop) => {
    pose.laptop = laptop;
    vi.mocked(listContracts).mockResolvedValue({ data: [{ id: 'c-1', band_id: 'b-1', event_id: null, title: 'Wedding agreement', type: 'contract', status: 'draft', client_name: 'Emma Parker', content: 'Two sets.', event_date: '2027-02-20', sent_at: null, version: 1, created_at: '2026-11-01T10:00:00Z' }], error: null } as never);
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Wedding agreement' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = await screen.findByTestId('contract-form');
    const details = within(form).getByRole('button', { name: /^Details/ });
    if (details.getAttribute('aria-expanded') !== 'true') fireEvent.click(details);
    const rider = within(form).getByRole('button', { name: 'Rider' });
    const half = rider.closest('.bw-fold-form > *')!;
    /** What stands in the same half before the row the finger is on. */
    const above = () => {
      const all = document.createRange();
      all.setStart(half, 0);
      all.setEndBefore(rider);
      return all.toString();
    };
    const before = above();
    fireEvent.click(rider);
    expect(rider.isConnected).toBe(true);
    expect(rider.closest('.bw-fold-form > *')).toBe(half);
    expect(above()).toBe(before);
  });
});
