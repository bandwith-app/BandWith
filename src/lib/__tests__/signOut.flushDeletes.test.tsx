import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act, waitFor } from '@testing-library/react';

/**
 * U2.5: deletes still waiting for their Undo run on logout, before the
 * session ends (harness from authSignOutAwaits.test.tsx).
 */
const U = 'aaaaaaaa-1111-4111-8111-111111111111';
const LIST = `bw:rehearsal_notes_rejected:${U}`;
const q = vi.hoisted(() => ({ pending: [] as unknown[], put: [] as string[], order: [] as string[] }));
const chain: Record<string, unknown> = {};
for (const m of ['select', 'eq', 'update', 'insert', 'upsert']) chain[m] = () => chain;
chain.single = async () => ({ data: { id: U, email: 'a@example.test', full_name: 'A' }, error: null });
chain.maybeSingle = chain.single;
vi.mock('../supabase', () => ({
  supabase: {
    from: () => chain,
    rpc: async () => ({ data: null, error: null }),
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: async () => ({ data: { session: null } }),
      signOut: async () => ({ error: null }),
    },
  },
  getSafeUser: async () => ({ data: { user: { id: U } } }),
  getSessionOfflineSafe: async () => ({ session: { user: { id: U, email: 'a@example.test' } } }),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: async () => {
    q.order.push('signOut');
    return { error: null };
  },
  resetPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  updatePassword: vi.fn(),
  updatePasswordWithToken: vi.fn(),
  RECOVERY_FLAG: 'bw_recovery',
}));
vi.mock('../services/presence', () => ({ cleanupPresence: () => {} }));
vi.mock('../stageBleNative', () => ({ clearStageCache: () => {} }));
// With #287's exports too, so this survives that merge.
vi.mock('../services/pushNotifications', () => ({
  unregisterPushToken: async () => {},
  flushQueuedPushRevocations: async () => {},
  forgetPushAccount: async () => {},
  subscribeToPush: async () => {},
}));
vi.mock('../services/appBadge', () => ({ syncAppBadge: () => {} }));
vi.mock('../regiaAudio', () => ({
  clearDownloadedAudio: async () => {},
  finishPendingAudioCleanup: async () => {},
  legacyAudioSignedIn: async () => {},
}));
vi.mock('../offline/syncQueue', () => ({
  processSyncQueue: async () => {},
  getPendingMutations: async () => q.pending,
  getOfflineQueueKey: (u: string) => `bw:offline_queue:${u}`,
  sendQueueBeforeSignOut: async () => {},
}));
/** This build's clear (before #292): every bw: key, a moment later (IndexedDB is async). */
vi.mock('../offline/storage', () => ({
  clearOfflineCache: async () => {
    await new Promise((r) => setTimeout(r, 30));
    const all = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    for (const k of all) if (k.startsWith('bw:')) localStorage.removeItem(k);
  },
  getOfflineItem: async () => null,
  setOfflineItem: async (k: string) => {
    q.put.push(k);
  },
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  listOfflineKeys: async () => [],
  // Before #292: no keep list of its own (signOutWipe uses its copy).
  KEEP_ON_SIGN_OUT_PREFIXES: undefined,
}));

vi.mock('../deferredDelete', () => ({
  flushDeletes: async () => {
    q.order.push('flush');
  },
}));

const told = vi.hoisted(() => ({ kept: [] as unknown[] }));
vi.mock('../answerNotice', () => ({
  untoldAnswers: () => told.kept,
  resendUntold: async () => {
    q.order.push('untold');
    return { told: 1, failed: 0 };
  },
}));

import { AuthProvider, useAuth } from '../AuthContext';

describe('U2.5: logout runs the deletes waiting for Undo first', () => {
  beforeEach(() => {
    localStorage.clear();
    q.pending = [];
    q.put = [];
    q.order = [];
    told.kept = [];
  });

  const mount = async () => {
    let auth!: ReturnType<typeof useAuth>;
    const Probe = () => {
      auth = useAuth();
      return null;
    };
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(auth.user?.id).toBe(U));
    return () => auth;
  };

  it('flushes before the session ends', async () => {
    const auth = await mount();
    await act(async () => {
      await auth().signOut();
    });
    expect(q.order).toEqual(['flush', 'signOut']);
  });

  it('an answer the admins weren’t told of is tried once more, while the session is still valid', async () => {
    told.kept = [{ eventId: 'e1' }];
    const auth = await mount();
    await act(async () => {
      await auth().signOut();
    });
    expect(q.order).toEqual(['flush', 'untold', 'signOut']);
  });

  it('a deleted account does not run them', async () => {
    const auth = await mount();
    await act(async () => {
      await auth().signOut({ discardPendingWrites: true });
    });
    expect(q.order).toEqual(['signOut']);
  });
});
