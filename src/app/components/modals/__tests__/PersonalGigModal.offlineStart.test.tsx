import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

// Second review of train 4. The app opened with no signal and an expired token: the library reports
// nobody signed in, the stored session is still the account's, and a personal gig could not be kept.
const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const h = vi.hoisted(() => ({ online: false, script: [] as unknown[] }));
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'update', 'insert', 'upsert']) chain[m] = () => chain;
  chain.single = chain.maybeSingle = async () => ({ data: null, error: { message: 'Failed to fetch' } });
  return {
    isDemoMode: false,
    supabase: {
      from: () => chain,
      rpc: async () => ({ data: null, error: { message: 'Failed to fetch' } }),
      auth: {
        onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
          setTimeout(() => cb('INITIAL_SESSION', null), 0);
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
        getSession: async () => ({ data: { session: null } }),
      },
    },
    getSafeUser: async () => ({ data: { user: { id: A } } }),
    getSessionOfflineSafe: async () => ({ session: { user: { id: A, email: 'a@example.test' } } }),
    signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn(), resetPassword: vi.fn(), signInWithOAuth: vi.fn(), updatePasswordWithToken: vi.fn(),
    RECOVERY_FLAG: 'bw_recovery',
  };
});
vi.mock('@/lib/services/presence', () => ({ cleanupPresence: () => {} }));
vi.mock('@/lib/stageBleNative', () => ({ clearStageCache: () => {}, setStageCacheUser: () => {} }));
vi.mock('@/lib/services/pushNotifications', () => ({ unregisterPushToken: vi.fn(), flushQueuedPushRevocations: async () => {}, forgetPushAccount: async () => {}, subscribeToPush: async () => {} }));
vi.mock('@/lib/services/appBadge', () => ({ syncAppBadge: () => {} }));
vi.mock('@/lib/regiaAudio', () => ({ clearDownloadedAudio: async () => {}, finishPendingAudioCleanup: async () => {}, legacyAudioSignedIn: async () => {} }));
vi.mock('@/lib/offline/useNetworkStatus', () => ({ getIsNetworkOnline: () => h.online, reportNetworkStatus: () => {}, isOfflineError: (e: Error) => /fetch|offline/i.test(e?.message ?? '') }));
vi.mock('@/lib/services/eventRowSave', () => ({ rowClashes: async () => [], saveEventRow: async () => h.script.shift() }));

import { AuthProvider } from '@/lib/AuthContext';
import { clashQuestion } from '@/lib/changedMeanwhile';
import * as queue from '@/lib/offline/syncQueue';
import { PersonalGigModal } from '../PersonalGigModal';

const row = { title: 'Solo set', event_date: '2027-01-23', start_time: '20:00', end_time: '23:00', venue_name: 'Pier 17 Loft', fee: 100, notes: null as string | null };
const gig = { id: 'e1', title: row.title, eventDate: row.event_date, startTime: row.start_time, endTime: row.end_time, venueName: row.venue_name, fee: row.fee, notes: '', opened: row };
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });

beforeEach(() => { localStorage.clear(); h.script = []; h.online = false; });
afterEach(cleanup);

it('an edit made there is kept for the account, and the form closes', async () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  // The queue heard "nobody" before the stored session was read.
  await queue.getPendingMutations();
  render(<AuthProvider><PersonalGigModal isOpen onClose={onClose} userId={A} initialData={gig} onSaved={onSaved} /></AuthProvider>);
  await waitFor(() => expect(queue.offlineQueueUser()).toBe(A));
  type(document.querySelector('textarea')!, 'Bring the small PA');
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 5000 });
  expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Bring the small PA' }));
  expect((await queue.getPendingMutations()).map((m) => m.payload.updates.notes)).toEqual(['Bring the small PA']);
});

it('theirs picked, then the signal goes: the gig shows theirs', async () => {
  queue.setOfflineQueueUser(A);
  h.online = true;
  h.script = [
    { kind: 'clash', clashes: [{ unit: 'notes', mine: { notes: 'Bring the small PA' }, theirs: { notes: 'Load in from Kent Ave' } }], row: {} },
    { kind: 'error', error: new Error('Failed to fetch') },
  ];
  await queue.clearOfflineQueue(A);
  const onSaved = vi.fn();
  render(<PersonalGigModal isOpen onClose={() => {}} userId={A} initialData={gig} onSaved={onSaved} />);
  type(document.querySelector('textarea')!, 'Bring the small PA');
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(clashQuestion()).toBeTruthy());
  clashQuestion()!.answer({ notes: 'theirs' });
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(onSaved.mock.calls[0][0].notes).toBe('Load in from Kent Ave');
});
