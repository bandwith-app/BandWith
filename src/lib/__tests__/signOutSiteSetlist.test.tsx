import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, act, waitFor } from '@testing-library/react';

/** What was typed for a setlist from the website leaves the device with its account. */
const U = 'aaaaaaaa-1111-4111-8111-111111111111';
const LIST = `bw:rehearsal_notes_rejected:${U}`;
const q = vi.hoisted(() => ({ pending: [] as unknown[], put: [] as string[] }));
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
      getSession: async () => ({ data: { session: { user: { id: U, email: 'a@example.test' } } } }),
      signOut: async () => ({ error: null }),
    },
  },
  getSafeUser: async () => ({ data: { user: { id: U } } }),
  getSessionOfflineSafe: async () => ({ session: { user: { id: U, email: 'a@example.test' } } }),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: async () => ({ error: null }),
  resetPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  updatePassword: vi.fn(),
  updatePasswordWithToken: vi.fn(),
  RECOVERY_FLAG: 'bw_recovery',
}));
vi.mock('../services/presence', () => ({ cleanupPresence: () => {} }));
vi.mock('../stageBleNative', () => ({ clearStageCache: () => {}, setStageCacheUser: () => {} }));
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

import { AuthProvider, useAuth } from '../AuthContext';
import { SMALL } from '../__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, saveSiteProgress, waitingSiteSetlist } from '../siteSetlist';

describe('signing out, or deleting the account', () => {
  it.each([['signs out', undefined], ['deletes the account', { discardPendingWrites: true }]])('%s: the typed words and chords go', async (_, opts) => {
    localStorage.clear();
    window.history.replaceState(null, '', `/#setlist=${SMALL}`);
    captureSiteSetlist();
    saveSiteProgress(waitingSiteSetlist()!.id, 'b1', { setlistId: 's', songIds: {}, own: { 'valerie|': { lyrics: 'Lanterns on the pier' } } }, U);
    let auth!: ReturnType<typeof useAuth>;
    const Probe = () => {
      auth = useAuth();
      return null;
    };
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(auth.user?.id).toBe(U));
    await act(async () => {
      await auth.signOut(opts);
    });
    expect(localStorage.getItem('bw-site-setlist')).not.toContain('Lanterns');
    expect(waitingSiteSetlist()!.list.band).toBe('The Late Trains');
  });
});
