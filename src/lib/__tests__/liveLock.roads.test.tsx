/** The roads into the app that only a phone has: a sign-in link from outside, and an account that leaves. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  opened: null as null | ((data: { url: string }) => void),
  exchange: vi.fn(async (_code: string) => ({ data: {}, error: null })),
  gate: vi.fn((_proceed?: () => void) => false),
}));
vi.mock('@capacitor/core', async (orig) => ({ ...(await orig<object>()), Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => false, getPlatform: () => 'ios' } }));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (_: string, f: (data: { url: string }) => void) => ((h.opened = f), { remove: () => {} }),
    getLaunchUrl: async () => null,
  },
}));
vi.mock('@capacitor/browser', () => ({ Browser: { close: async () => {} } }));
const session = { user: { id: 'u1', email: 'u1@example.test' } };
vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: async () => ({ data: { session } }),
      exchangeCodeForSession: h.exchange,
    },
  },
  getSafeUser: async () => session.user,
  getSessionOfflineSafe: async () => ({ session }),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resetPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  updatePassword: vi.fn(),
  updatePasswordWithToken: vi.fn(),
  RECOVERY_FLAG: 'bw_recovery',
  isDemoMode: false,
}));
vi.mock('../liveLock', () => ({ lockGate: h.gate }));
vi.mock('../services/biometric', () => ({ getQuickSignInOwner: async () => null, updateStoredSession: async () => {} }));

import { AuthProvider } from '../AuthContext';

afterEach(cleanup);

describe('a sign-in link while BandWith is locked in Live', () => {
  it('is not used until the unlock', async () => {
    render(<AuthProvider><span /></AuthProvider>);
    await waitFor(() => expect(h.opened).not.toBeNull());
    let later: (() => void) | undefined;
    h.gate.mockImplementation((proceed?: () => void) => ((later = proceed), true));
    await act(async () => h.opened!({ url: 'com.bandwith.app://auth/callback?code=abc' }));
    expect(h.exchange).not.toHaveBeenCalled();
    h.gate.mockImplementation(() => false);
    await act(async () => later!());
    expect(h.exchange).toHaveBeenCalledWith('abc');
  });
});
