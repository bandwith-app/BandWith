import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

// Owner, 12-11: "if I open the app from scratch with no internet I can't get
// in, because I can't sign in". Signing out with no signal is one way there:
// the sign-out empties this phone and getting back in needs the network. Now
// it asks first; closed or "Stay signed in", nothing happens.

const auth = vi.hoisted(() => ({ signOut: vi.fn(async () => ({ error: null })), online: true }));
vi.mock('../appLock', () => ({ isAppLockedNow: () => false }));
vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: async () => ({ data: { session: { user: { id: 'u-a' } } } }),
    },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }), maybeSingle: async () => ({ data: null, error: null }) }) }) }),
  },
  getSafeUser: async () => null,
  getSessionOfflineSafe: async () => ({ session: { user: { id: 'u-a' } }, offline: !auth.online }),
  signIn: vi.fn(), signUp: vi.fn(), signOut: auth.signOut, resetPassword: vi.fn(),
  signInWithOAuth: vi.fn(), updatePassword: vi.fn(), RECOVERY_FLAG: 'recovery',
}));
vi.mock('../services/presence', () => ({ cleanupPresence: vi.fn() }));
vi.mock('../services/pushNotifications', () => ({ unregisterPushToken: vi.fn(async () => {}), flushQueuedPushRevocations: vi.fn(async () => 0) }));
vi.mock('../services/appBadge', () => ({ syncAppBadge: vi.fn() }));
vi.mock('../stageBleNative', () => ({ clearStageCache: vi.fn(), setStageCacheUser: vi.fn() }));
vi.mock('../regiaAudio', () => ({ clearDownloadedAudio: async () => {}, finishPendingAudioCleanup: async () => {}, legacyAudioSignedIn: async () => {} }));
vi.mock('../offline/syncQueue', () => ({
  processSyncQueue: vi.fn(async () => {}),
  getPendingMutations: vi.fn(async () => []),
  getOfflineQueueKey: (u: string) => `bw:offline_queue:${u}`,
  sendQueueBeforeSignOut: vi.fn(async () => {}),
  clearOfflineQueue: vi.fn(async () => {}),
}));
vi.mock('../services/chats', () => ({ getChats: async () => ({ data: [], error: null }) }));
vi.mock('@/app/hooks/useLiveOutbox', () => ({ sendWaitingNow: vi.fn(async () => ({ left: 0, refused: 0, refusedNotes: 0, busy: false })) }));
vi.mock('../livePackStore', () => ({ deleteAllPacks: vi.fn(async () => {}), LIVE_PACK_CHANGED: 'bw:live-pack-changed' }));

import { AuthProvider, useAuth } from '../AuthContext';
import { OfflineSignOutSheet } from '@/app/components/layout/OfflineSignOutSheet';

let result: unknown = undefined;
let inFlight: Promise<unknown> = Promise.resolve();
const SignOutButton = () => {
  const { signOut, user } = useAuth();
  return (
    <button type="button" disabled={!user} onClick={() => (inFlight = signOut().then((r) => (result = r)))}>
      sign me out
    </button>
  );
};
const renderApp = async () => {
  render(
    <AuthProvider>
      <SignOutButton />
      <OfflineSignOutSheet />
    </AuthProvider>,
  );
  await waitFor(() => expect((screen.getByText('sign me out') as HTMLButtonElement).disabled).toBe(false));
};

beforeEach(() => {
  localStorage.clear();
  auth.signOut.mockClear();
  auth.online = true;
  result = undefined;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => auth.online);
});
afterEach(async () => {
  await Promise.race([inFlight, new Promise((r) => setTimeout(r, 400))]);
  cleanup();
  vi.restoreAllMocks();
});

describe('signing out with no internet', () => {
  it('asks first; "Stay signed in" keeps the session and this phone’s data', async () => {
    auth.online = false;
    await renderApp();
    fireEvent.click(screen.getByText('sign me out'));
    expect(await screen.findByText('No internet')).toBeTruthy();
    expect(screen.getByText(/can’t sign back in until you’re online again/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(result).toMatchObject({ cancelled: true }));
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('"Sign out anyway" signs out', async () => {
    auth.online = false;
    await renderApp();
    fireEvent.click(screen.getByText('sign me out'));
    fireEvent.click(await screen.findByText('Sign out anyway'));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
  });

  it('online: signs out without asking', async () => {
    await renderApp();
    fireEvent.click(screen.getByText('sign me out'));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('No internet')).toBeNull();
  });
});
