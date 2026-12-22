// Another account signs in with no sign-out in between (a sign-in link, or
// another tab): everything the app held for the first one goes with it.
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

const h = vi.hoisted(() => ({ auth: null as unknown, mounts: 0, reset: 0, bands: [{ id: 'b1' }] as { id: string }[] }));
const as = (id: string | null) => ({ isAuthenticated: !!id, loading: false, userMode: null, profile: id ? { id } : null, isPasswordRecovery: false, user: id ? { id, email: 'x@example.test' } : null, signOut: async () => ({ error: null }) });

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: h.bands, loading: false, refreshBands: async () => {}, error: null }) }));
vi.mock('@/lib/OnboardingContext', () => {
  const resetOnboarding = () => { h.reset += 1; };
  const startOnboarding = () => {};
  return { useOnboarding: () => ({ startOnboarding, goToStep: () => {}, resetOnboarding, resumeOnboarding: () => {}, path: null, joinedEarly: false }) };
});
vi.mock('@/lib/deputyClaim', () => ({
  claimPendingDeputyToken: async () => {},
  deputyTokenFromUrl: () => null,
  pendingDeputyToken: () => null,
  savePendingDeputyToken: () => {},
  useDeputyClaim: () => ({ pending: false, result: null, dismiss: () => {} }),
}));
vi.mock('@/lib/services/deputies', () => ({ listMyDeputyGigs: async () => ({ data: { bands: [] }, error: null }) }));
vi.mock('@/lib/services/invitations', () => ({ inviteTokenFromUrl: () => null }));
vi.mock('@/lib/chartInbox', () => ({ isOpenedFileUrl: () => false, receiveChartFile: async () => {} }));
vi.mock('@/lib/appLock', () => ({ appLockSupported: () => false, adoptLegacyAppLock: () => {}, markUnlocked: () => {}, shouldLockOnLaunch: () => false }));
vi.mock('@/lib/i18n/serverLocale', () => ({ useServerLocaleSync: () => {} }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: async () => ({ data: null, error: null }), auth: {} } }));
vi.mock('../auth/callback', () => ({ default: () => null }));
vi.mock('../AuthenticatedApp', () => ({
  default: function Held() {
    // What the first account had on screen, kept in this component's state.
    const [mine] = React.useState(() => (h.auth as { user: { id: string } | null }).user?.id ?? 'nobody');
    React.useEffect(() => { h.mounts += 1; }, []);
    return <div data-testid="app">{mine}</div>;
  },
}));
vi.mock('../components/onboarding/OnboardingFlow', () => ({ default: () => <form aria-label="Sign in" /> }));

import App from '../App';

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
beforeEach(() => {
  localStorage.clear();
  Object.assign(h, { mounts: 0, reset: 0, bands: [{ id: 'b1' }], auth: as('A') });
});

describe('the account changes with no sign-out', () => {
  it('nothing of A’s stays in the app, and the sign-up steps A was on are forgotten', async () => {
    const view = render(<App />);
    expect((await screen.findByTestId('app')).textContent).toBe('A');
    h.auth = as('B');
    view.rerender(<App />);
    await settle();
    expect(screen.getByTestId('app').textContent).toBe('B');
    expect(h.reset).toBe(1);
  });

  it('B has no band yet: B gets the band set-up, though A had finished it in this run', async () => {
    h.auth = { ...as('A'), userMode: 'solo' };
    const view = render(<App />);
    await screen.findByTestId('app');
    h.auth = as('B');
    h.bands = [];
    view.rerender(<App />);
    await settle();
    expect(screen.queryByTestId('app')).toBeNull();
    expect(screen.getByRole('form', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('the same account with a new session (a token renewed) keeps the app as it is', async () => {
    const view = render(<App />);
    await screen.findByTestId('app');
    h.auth = as('A');
    view.rerender(<App />);
    await settle();
    expect(h.mounts).toBe(1);
    expect(h.reset).toBe(0);
  });

  it('a sign-out doesn’t draw the app once more for nobody', async () => {
    const view = render(<App />);
    await screen.findByTestId('app');
    h.auth = as(null);
    view.rerender(<App />);
    await settle();
    expect(h.mounts).toBe(1);
    expect(screen.queryByTestId('app')).toBeNull();
  });
});
