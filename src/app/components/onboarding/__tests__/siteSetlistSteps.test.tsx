/** The website setlist in the onboarding's screens: the encore line, what expired, what was saved. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, siteTitleKey } from '@/lib/siteSetlist';

const ob = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ob.value,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'a@example.com' } }) }));

import { AddSongs } from '../AddSongs';

const base = { songs: [], addSong: vi.fn(), removeSong: vi.fn(), addSongs: vi.fn(), seedSiteSetlist: vi.fn(), path: 'creator', siteListNotice: null };

beforeEach(() => {
  localStorage.clear();
  clearSiteSetlist();
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
});
afterEach(cleanup);

const show = (over: Record<string, unknown>) => {
  ob.value = { ...base, ...over };
  render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
};

describe('the songs step', () => {
  it('says which set the encore becomes, only when there is one', () => {
    show({ songs: [{ id: 's', title: 'September', siteKey: siteTitleKey('September') }, { id: 't', title: 'Valerie', siteKey: siteTitleKey('Valerie') }] });
    expect(screen.getByText('The encore becomes Set 2.')).toBeTruthy();
    cleanup();
    show({ songs: [{ id: 't', title: 'Valerie', siteKey: siteTitleKey('Valerie') }] });
    expect(screen.queryByText(/encore/i)).toBeNull();
    expect(screen.queryByText(/sets are numbered/)).toBeNull();
  });

  it.each([
    ['gone', 'The setlist from the website has expired, so its songs were taken off.'],
    ['replaced', 'A newer setlist from the website replaced the earlier one.'],
  ])('L3: %s is said', (siteListNotice, text) => {
    show({ siteListNotice });
    expect(screen.getByText(text)).toBeTruthy();
  });
});
