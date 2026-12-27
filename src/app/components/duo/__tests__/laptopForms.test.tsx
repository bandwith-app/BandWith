/**
 * Dec 26: on the Duo as a laptop a form kept only its title on the upright half and its fields on the
 * flat one, some of them past its edge. Now the title comes with the form's first things, the fields
 * that follow lie on the Deck (as Band details, IdentityHub.removeLogo.test.tsx). Any other pose: one column.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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
    expect(deck).toContain('Full name');
    expect(display.queryByLabelText(/Full name/)).toBeNull();
  });

  it('New band: what they play with the title, the name below', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    const { display, deck } = halves();
    expect(display.getByRole('heading', { name: 'New band' })).toBeTruthy();
    expect(!!display.queryByRole('button', { name: /Guitar/ })).toBe(laptop);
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

  it('a new document: title and client with the heading, the text below', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'New contract' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Blank document' }));
    await screen.findByTestId('contract-form');
    const { display, deck } = halves();
    expect(!!display.queryByLabelText(/^Document title/)).toBe(laptop);
    expect(!!display.queryByLabelText(/^Client \/ venue/)).toBe(laptop);
    expect(screen.getAllByLabelText(/^Client \/ venue/)).toHaveLength(1);
    expect(deck).toContain('Notes & terms');
  });
});
