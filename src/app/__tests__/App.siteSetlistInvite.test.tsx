/** An invite comes before the website's setlist. */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ token: null as string | null, hidden: undefined as boolean | undefined }));
const auth = { isAuthenticated: true, loading: false, userMode: null, profile: { id: 'A' }, isPasswordRecovery: false, user: { id: 'A', email: 'x@example.test' }, signOut: async () => ({ error: null }) };

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [{ id: 'b1' }], selectedBand: null, selectBand: async () => {}, loading: false, refreshBands: async () => {}, error: null }) }));
vi.mock('@/lib/OnboardingContext', () => ({ useOnboarding: () => ({ startOnboarding: () => {}, goToStep: () => {}, resetOnboarding: () => {}, resumeOnboarding: () => {}, path: null, joinedEarly: false }) }));
vi.mock('@/lib/deputyClaim', () => ({
  claimPendingDeputyToken: async () => {},
  deputyTokenFromUrl: () => null,
  pendingDeputyToken: () => null,
  savePendingDeputyToken: () => {},
  useDeputyClaim: () => ({ pending: false, result: null, dismiss: () => {} }),
}));
vi.mock('@/lib/services/deputies', () => ({ listMyDeputyGigs: async () => ({ data: { bands: [] }, error: null }) }));
vi.mock('@/lib/services/invitations', () => ({ inviteTokenFromUrl: () => h.token }));
vi.mock('@/lib/chartInbox', () => ({ isOpenedFileUrl: () => false, receiveChartFile: async () => {} }));
vi.mock('@/lib/appLock', () => ({ appLockSupported: () => false, adoptLegacyAppLock: () => {}, markUnlocked: () => {}, shouldLockOnLaunch: () => false }));
vi.mock('@/lib/i18n/serverLocale', () => ({ useServerLocaleSync: () => {} }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: async () => ({ data: null, error: null }), auth: {} } }));
vi.mock('../auth/callback', () => ({ default: () => null }));
vi.mock('../AuthenticatedApp', () => ({ default: () => <div data-testid="app" /> }));
vi.mock('../components/notifications/InviteLinkNotice', () => ({ default: () => null }));
vi.mock('../components/setlists/SiteSetlistSheet', () => ({
  SiteSetlistSheet: (p: { hidden: boolean }) => {
    h.hidden = p.hidden;
    return null;
  },
}));

import App from '../App';

beforeEach(() => {
  localStorage.clear();
  h.hidden = undefined;
});

describe('the website setlist and an invite', () => {
  it.each([['an invite link open', 'tok', true], ['no invite', null, false]])('%s', async (_, token, hidden) => {
    h.token = token;
    render(<App />);
    await waitFor(() => expect(h.hidden).toBe(hidden));
  });
});
