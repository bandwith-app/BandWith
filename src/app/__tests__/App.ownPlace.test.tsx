// Two-people run 51924899153, E2: Marta left her only band, opened the app and got "How do you start?",
// with her songs behind "No band yet". What is somebody's own opens on their own Home, on any device.
import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';

type Mode = 'solo' | 'member' | null;
const h = vi.hoisted(() => ({
  mode: null as string | null, profileKnown: true, bands: [] as { id: string; name: string }[], bandsLoading: false, bandsError: null as Error | null,
  ask: null as unknown as () => Promise<unknown>, asked: 0, saved: 0, mounts: 0, deputy: [] as unknown[],
}));

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true, loading: false, userMode: h.mode, profile: h.profileKnown ? { id: 'A', user_mode: h.mode } : null, isPasswordRecovery: false,
    user: { id: 'A', email: 'x@example.test' }, signOut: async () => ({ error: null }), refreshProfile: async () => {},
  }),
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: h.bands, loading: h.bandsLoading, refreshBands: async () => {}, error: h.bandsError }), useOptionalBand: () => null }));
vi.mock('@/lib/OnboardingContext', () => {
  const nothing = () => {};
  return { useOnboarding: () => ({ startOnboarding: nothing, goToStep: nothing, resetOnboarding: nothing, resumeOnboarding: nothing, path: null, joinedEarly: false }) };
});
vi.mock('@/lib/deputyClaim', () => ({
  claimPendingDeputyToken: async () => {}, deputyTokenFromUrl: () => null, pendingDeputyToken: () => null, savePendingDeputyToken: () => {},
  useDeputyClaim: () => ({ pending: false, result: null, dismiss: () => {} }),
}));
vi.mock('@/lib/services/deputies', () => ({ listMyDeputyGigs: async () => ({ data: { bands: h.deputy }, error: null }) }));
vi.mock('@/lib/services/ownThings', () => ({
  getOwnThings: () => { h.asked += 1; return h.ask(); },
  choseOwnPlace: async () => { h.saved += 1; },
}));
vi.mock('@/lib/services/invitations', () => ({ inviteTokenFromUrl: () => null, getMyPendingInvitations: async () => [] }));
vi.mock('@/lib/chartInbox', () => ({ isOpenedFileUrl: () => false, receiveChartFile: async () => {} }));
vi.mock('@/lib/appLock', () => ({ appLockSupported: () => false, adoptLegacyAppLock: () => {}, markUnlocked: () => {}, shouldLockOnLaunch: () => false }));
vi.mock('@/lib/i18n/serverLocale', () => ({ useServerLocaleSync: () => {} }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: async () => ({ data: null, error: null }), auth: {} } }));
vi.mock('../auth/callback', () => ({ default: () => null }));
vi.mock('../components/deputy/DeputyHome', () => ({ default: () => <div data-testid="subs" /> }));
vi.mock('../components/onboarding/BandsLoadError', () => ({ BandsLoadError: () => null, default: ({ onRetry }: { onRetry: () => void }) => <button onClick={onRetry}>Try again</button> }));
vi.mock('../AuthenticatedApp', () => ({
  default: function Home({ left }: { left?: { band: string; songs: boolean } | null }) {
    React.useEffect(() => { h.mounts += 1; }, []);
    return <div data-testid="app">{left ? `${left.band}:${left.songs}` : 'home'}</div>;
  },
}));
const drawn = vi.fn();
vi.mock('../components/onboarding/OnboardingFlow', () => ({ default: () => { drawn(); return <h1>How do you start?</h1>; } }));

import App from '../App';
// The screens' chunks, fetched before: only the answers are waited for.
beforeAll(async () => {
  await Promise.all([import('../components/onboarding/QuickSignInOffer'), import('../components/setlists/SiteSetlistSheet')]);
}, 60_000);

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 60))));
const says = (songs: boolean, dates: boolean, solo = false) => async () => ({ data: { songs, dates, solo }, error: null });
const lost = async () => ({ data: null, error: new TypeError('Failed to fetch') });
const start = async (mode: Mode, ask: () => Promise<unknown>) => { h.mode = mode; h.ask = ask; const v = render(<App />); await settle(); return v; };
beforeEach(() => {
  localStorage.clear(); drawn.mockClear();
  Object.assign(h, { mode: null, profileKnown: true, bands: [], bandsLoading: false, bandsError: null, asked: 0, saved: 0, mounts: 0, deputy: [] });
});

describe('no band: where the app opens', () => {
  it.each([['songs', says(true, false)], ['dates', says(false, true)]])('with %s of their own: their Home, kept on the profile, and the newcomer page is never drawn', async (_w, ask) => {
    await start('member', ask);
    expect(screen.getByTestId('app').textContent).toBe('home');
    expect(drawn).not.toHaveBeenCalled();
    expect(h.saved).toBe(1);
  });

  it('"No band yet" chosen before: their Home at once, nothing asked', async () => {
    await start('solo', says(false, false));
    expect(screen.getByTestId('app')).toBeInTheDocument();
    expect(h.asked).toBe(0);
  });

  it('chosen on another device, and the profile isn’t here yet: the answer brings it', async () => {
    h.profileKnown = false;
    await start(null, says(false, false, true));
    expect(screen.getByTestId('app')).toBeInTheDocument();
    expect(drawn).not.toHaveBeenCalled();
  });

  it('nothing of their own: "How do you start?", and nothing is written', async () => {
    await start(null, says(false, false));
    expect(screen.getByText('How do you start?')).toBeInTheDocument();
    expect(h.saved).toBe(0);
  });

  it('neither page while the answer is on its way', async () => {
    let answer: (v: unknown) => void = () => {};
    await start(null, () => new Promise((r) => { answer = r; }));
    expect(screen.queryByTestId('app')).toBeNull();
    expect(drawn).not.toHaveBeenCalled();
    await act(async () => { answer({ data: { songs: true, dates: false, solo: false }, error: null }); });
    await settle();
    expect(screen.getByTestId('app')).toBeInTheDocument();
    expect(drawn).not.toHaveBeenCalled();
  });

  it('no signal and no answer: it says so and asks again, never the newcomer page', async () => {
    await start('member', lost);
    expect(drawn).not.toHaveBeenCalled();
    h.ask = says(true, false);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(screen.getByTestId('app')).toBeInTheDocument();
  });

  it('a server that can’t answer doesn’t stop somebody new', async () => {
    await start(null, async () => ({ data: null, error: Object.assign(new Error('no function'), { code: 'PGRST202' }) }));
    expect(screen.getByText('How do you start?')).toBeInTheDocument();
  });

  it('a sub with nothing of their own still opens on Sub gigs', async () => {
    h.deputy = [{ id: 'x' }];
    await start(null, says(false, false));
    expect(screen.getByTestId('subs')).toBeInTheDocument();
  });
});

describe('the only band is gone', () => {
  const leave = async (mode: Mode, ask: () => Promise<unknown>) => {
    h.bands = [{ id: 'b1', name: 'Velvet Static' }];
    const v = await start(mode, ask);
    expect(screen.getByTestId('app').textContent).toBe('home');
    expect(h.asked).toBe(0);
    drawn.mockClear();
    h.bands = [];
    v.rerender(<App />);
    await settle();
    return v;
  };
  it.each([['member', true], ['member', false], ['solo', true]] as const)('mode %s, songs %s: a fresh Home that names the band, never the newcomer page', async (mode, songs) => {
    const v = await leave(mode, says(songs, false));
    expect(screen.getByTestId('app').textContent).toBe(`Velvet Static:${songs}`);
    expect(h.mounts).toBe(2);
    expect(drawn).not.toHaveBeenCalled();
    // In a band again: nothing about the old one.
    h.bands = [{ id: 'b2', name: 'Night Owls' }];
    v.rerender(<App />);
    await settle();
    expect(screen.getByTestId('app').textContent).toBe('home');
  });
  it('with no answer it still opens their Home', async () => {
    await leave('member', lost);
    expect(screen.getByTestId('app').textContent).toBe('Velvet Static:false');
    expect(drawn).not.toHaveBeenCalled();
  });
});
