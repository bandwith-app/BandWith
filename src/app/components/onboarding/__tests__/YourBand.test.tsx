/** First arrival (2.0): the band's name and what you play, then Home. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, siteTitleKey } from '@/lib/siteSetlist';

const h = vi.hoisted(() => ({ ob: {} as Record<string, unknown>, user: {} as Record<string, unknown> }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => h.ob,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: h.user, profile: null, signOut: vi.fn(async () => ({ error: null })) }) }));

import { YourBand } from '../YourBand';
import { yourBandTyped } from '@/lib/yourBandDraft';

const saveBand = vi.fn(async (): Promise<{ ok: true } | { ok: false; error: string }> => ({ ok: true }));
const on = { onBack: vi.fn(), onBandReady: vi.fn() };
const show = (over: Record<string, unknown> = {}) => {
  h.ob = { path: 'creator', bandData: null, profileData: null, songs: [], siteListNotice: null, seedSiteSetlist: vi.fn(), saveBand, ...over };
  render(<YourBand {...on} />);
};
const createIt = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create band' })); });
const typeBand = (value: string) => fireEvent.change(screen.getByLabelText('Band name'), { target: { value } });

beforeEach(() => {
  localStorage.clear();
  clearSiteSetlist();
  h.user = { id: 'u1', email: 'a@example.com', user_metadata: { full_name: 'Leo M.' } };
  saveBand.mockClear();
  Object.values(on).forEach((f) => f.mockClear());
});
afterEach(cleanup);

describe('Your band', () => {
  it('a name and an instrument are enough to reach Home', async () => {
    show();
    typeBand('The Late Trains');
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    await createIt();
    expect(saveBand).toHaveBeenCalledWith(expect.objectContaining({ name: 'The Late Trains' }));
    expect(on.onBandReady).toHaveBeenCalledWith({ fullName: 'Leo M.', instruments: ['guitar'] });
  });

  it('the button always answers: it says what is missing, one thing at a time', async () => {
    show();
    await createIt();
    expect(screen.getByRole('alert')).toHaveTextContent('Give your band a name');
    typeBand('The Late Trains');
    await createIt();
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one');
    expect(saveBand).not.toHaveBeenCalled();
  });

  it('an instrument typed after Other counts without tapping Add', async () => {
    show();
    typeBand('The Late Trains');
    fireEvent.click(screen.getByRole('button', { name: 'Other…' }));
    fireEvent.change(screen.getByLabelText('Other instrument'), { target: { value: 'Banjo' } });
    await createIt();
    expect(on.onBandReady).toHaveBeenCalledWith({ fullName: 'Leo M.', instruments: ['Banjo'] });
  });

  it('the page loads again (or the phone closes the app): what was typed is still there, until the band is made', async () => {
    h.user = { id: 'u1', email: 'a@example.com' };
    show();
    expect(yourBandTyped('u1')).toBeNull();
    typeBand('The Late Trains');
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Leo M.' } });
    act(() => void window.dispatchEvent(new Event('pagehide')));
    cleanup();
    expect(yourBandTyped('u1')).not.toBeNull();
    // Never somebody else's.
    expect(yourBandTyped('u2')).toBeNull();
    show();
    expect(screen.getByLabelText('Band name')).toHaveValue('The Late Trains');
    expect(screen.getByLabelText('Your name')).toHaveValue('Leo M.');
    expect(screen.getByRole('button', { name: 'Guitar' })).toHaveAttribute('aria-pressed', 'true');
    await createIt();
    expect(on.onBandReady).toHaveBeenCalledWith({ fullName: 'Leo M.', instruments: ['guitar'] });
    cleanup();
    expect(yourBandTyped('u1')).toBeNull();
  });

  it('a band that could not be saved stays here, says so and tries again', async () => {
    saveBand.mockResolvedValueOnce({ ok: false, error: 'We couldn’t create the band.' });
    show({ profileData: { fullName: 'Leo M.', instruments: ['bass'] } });
    typeBand('The Late Trains');
    await createIt();
    expect(screen.getByText('We couldn’t create the band.')).toBeTruthy();
    expect(on.onBandReady).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(on.onBandReady).toHaveBeenCalledTimes(1);
  });

  it('asks the name only when nobody gave it', () => {
    show();
    expect(screen.queryByLabelText('Your name')).toBeNull();
    cleanup();
    h.user = { id: 'u1', email: 'a@example.com' };
    show();
    expect(screen.getByLabelText('Your name')).toBeTruthy();
  });
});

describe('the setlist made on the website', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', `/#setlist=${SMALL}`);
    captureSiteSetlist();
  });

  it('comes with the band, and says which set the encore becomes', () => {
    show({ songs: [{ id: 's', title: 'September', siteKey: siteTitleKey('September') }, { id: 't', title: 'Valerie', siteKey: siteTitleKey('Valerie') }] });
    expect(h.ob.seedSiteSetlist).toHaveBeenCalled();
    expect(screen.getByText('2 songs from your setlist')).toBeTruthy();
    expect(screen.getByText('The encore becomes Set 2.')).toBeTruthy();
  });

  it.each([
    ['gone', 'The setlist from the website has expired, so its songs were taken off.'],
    ['replaced', 'A newer setlist from the website replaced the earlier one.'],
  ])('%s is said', (siteListNotice, text) => {
    show({ siteListNotice });
    expect(screen.getByText(text)).toBeTruthy();
  });
});
