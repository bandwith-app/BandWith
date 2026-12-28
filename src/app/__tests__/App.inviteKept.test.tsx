// An invite opened from its link is still there after the page loads again (Google and Apple do that; so does a closed tab),
// until it is joined, declined or no longer good.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, act, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  user: null as { id: string; email: string } | null, bands: [] as { id: string; name: string }[], flow: {} as Record<string, unknown>, notice: null as Record<string, any> | null,
  joining: {} as Record<string, unknown>, read: 0, reset: 0, app: {} as Record<string, unknown>,
  picked: [] as string[], done: null as null | (() => void),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: !!h.user, loading: false, userMode: null, profile: h.user ? { id: h.user.id } : null, isPasswordRecovery: false, user: h.user, signOut: async () => ({ error: null }), refreshProfile: async () => {} }),
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: h.bands, selectedBand: h.bands.find((b) => b.id === h.picked[h.picked.length - 1]) ?? null, selectBand: async (id: string) => void h.picked.push(id), loading: false, refreshBands: async () => void h.read++, error: null }) }));
vi.mock('@/lib/OnboardingContext', () => {
  const nothing = () => {};
  return { useOnboarding: () => ({ startOnboarding: nothing, goToStep: nothing, resetOnboarding: () => { h.reset++; if (h.joining.joinedBandId) h.joining = {}; }, resumeOnboarding: nothing, path: null, joinedEarly: false, joinedBandId: null, joiningEarly: false, ...h.joining }) };
});
vi.mock('@/lib/deputyClaim', () => ({
  claimPendingDeputyToken: async () => {}, deputyTokenFromUrl: () => null, pendingDeputyToken: () => null, savePendingDeputyToken: () => {},
  useDeputyClaim: () => ({ pending: false, result: null, dismiss: () => {} }),
}));
vi.mock('@/lib/services/deputies', () => ({ listMyDeputyGigs: async () => ({ data: { bands: [] }, error: null }) }));
vi.mock('@/lib/services/ownThings', () => ({ getOwnThings: async () => ({ data: { songs: false, dates: false, solo: false }, error: null }), choseOwnPlace: async () => {} }));
vi.mock('@/lib/chartInbox', () => ({ isOpenedFileUrl: () => false, receiveChartFile: async () => {} }));
vi.mock('@/lib/appLock', () => ({ appLockSupported: () => false, adoptLegacyAppLock: () => {}, markUnlocked: () => {}, shouldLockOnLaunch: () => false }));
vi.mock('@/lib/i18n/serverLocale', () => ({ useServerLocaleSync: () => {} }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: async () => ({ data: null, error: null }), auth: {} } }));
vi.mock('../auth/callback', () => ({ default: () => null }));
vi.mock('../AuthenticatedApp', () => ({ default: (p: Record<string, unknown>) => { h.app = p; return <div data-testid="app" />; } }));
vi.mock('../components/setlists/SiteSetlistSheet', () => ({ SiteSetlistSheet: () => null }));
vi.mock('../components/onboarding/QuickSignInOffer', () => ({ default: () => null }));
vi.mock('../components/notifications/InviteLinkNotice', () => ({ default: (p: Record<string, unknown>) => { h.notice = p; return <div data-testid="notice" />; } }));
vi.mock('../components/onboarding/OnboardingFlow', () => ({ default: (p: Record<string, unknown>) => { h.flow = p; h.done = p.onComplete as () => void; return <div data-testid="flow" />; } }));

import App from '../App';

const TOKEN = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';
let again: (ui: React.ReactElement) => void = () => {};
const load = async (path: string) => {
  cleanup();
  window.history.replaceState(null, '', path);
  h.flow = {};
  h.notice = null;
  again = render(<App />).rerender;
  await act(async () => void (await new Promise((r) => setTimeout(r, 40))));
};
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Object.assign(h, { user: null, bands: [], picked: [], joining: {}, read: 0, reset: 0, app: {} });
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('an invite opened from its link', () => {
  it.each(['/?invite=', '/invite?invite='])('%s: the address bar is clean, and after the page loads again it is still there', async (path) => {
    await load(path + TOKEN);
    await waitFor(() => expect(h.flow.inviteToken).toBe(TOKEN), { timeout: 8000 });
    expect(window.location.pathname + window.location.search).toBe('/');
    // Back from Google: a new page, signed in, no band.
    h.user = { id: 'A', email: 'sam@example.test' };
    await load('/');
    await waitFor(() => expect(h.flow.inviteToken).toBe(TOKEN));
  });

  it('signed in with a band, "Not now": this account isn’t asked again, another one is', async () => {
    h.user = { id: 'A', email: 'sam@example.test' };
    h.bands = [{ id: 'b1', name: 'Velvet Static' }];
    await load(`/?invite=${TOKEN}`);
    await screen.findByTestId('notice', undefined, { timeout: 8000 });
    act(() => h.notice!.onLater());
    expect(screen.queryByTestId('notice')).toBeNull();
    await load('/');
    expect(screen.queryByTestId('notice')).toBeNull();
    h.user = { id: 'B', email: 'other@example.test' };
    await load('/');
    expect(h.notice?.token).toBe(TOKEN);
  });

  it('over: it is forgotten; already in its band: the band opens', async () => {
    h.user = { id: 'A', email: 'sam@example.test' };
    h.bands = [{ id: 'b1', name: 'Velvet Static' }, { id: 'b2', name: 'Night Owls' }];
    await load(`/?invite=${TOKEN}`);
    await screen.findByTestId('notice');
    await act(async () => h.notice!.onOpenBand('b2'));
    expect(h.picked).toEqual(['b2']);
    act(() => h.notice!.onDone());
    await load('/');
    expect(screen.queryByTestId('notice')).toBeNull();
  });

  it('something else chosen in the band set-up: the invite doesn’t come up again by itself', async () => {
    h.user = { id: 'A', email: 'sam@example.test' };
    await load(`/?invite=${TOKEN}`);
    await screen.findByTestId('flow');
    act(() => h.done!());
    await load('/');
    expect(h.flow.inviteToken).toBeUndefined();
  });

  // Second walk, 2-A1: accepted signed out, then signed in to an account with a band of its own. It joined, and nothing said so.
  it('accepted before signing in, by an account that has a band: the new one is read, in front, and said once', async () => {
    h.user = { id: 'A', email: 'sam@example.test' };
    h.bands = [{ id: 'b1', name: 'Harbor Lights' }, { id: 'b2', name: 'Velvet Static' }];
    // Its bands are known, the set-up is not for this account: the answer arrives after that.
    h.joining = { path: 'joiner', joiningEarly: true };
    await load('/');
    h.joining = { path: 'joiner', joinedEarly: true, joinedBandId: 'b2' };
    act(() => again(<App />));
    await waitFor(() => expect(h.picked).toEqual(['b2']));
    expect(h.read).toBe(1);
    act(() => again(<App />));
    await waitFor(() => expect(h.app.joined).toBe('Velvet Static'));
    expect(h.reset).toBeGreaterThan(0);
  });

  it('while it is being accepted the app doesn’t ask about the same invite; back from Google it joins from the notice', async () => {
    h.user = { id: 'A', email: 'sam@example.test' };
    h.bands = [{ id: 'b1', name: 'Harbor Lights' }, { id: 'b2', name: 'Velvet Static' }];
    h.joining = { path: 'joiner', joiningEarly: true };
    await load(`/?invite=${TOKEN}`);
    expect(screen.queryByTestId('notice')).toBeNull();
    h.joining = {};
    await load('/');
    await screen.findByTestId('notice');
    await act(async () => h.notice!.onJoined('b2'));
    expect(h.picked).toEqual(['b2']);
    await waitFor(() => expect(h.app.joined).toBe('Velvet Static'));
  });
});
