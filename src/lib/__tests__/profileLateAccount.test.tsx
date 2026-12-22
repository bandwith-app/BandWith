import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';

// The profile (name, phone) asked for one account and answered after somebody
// else signed in: it must not become theirs, on screen or in the database.
const h = vi.hoisted(() => ({
  onAuth: [] as ((e: string, s: unknown) => unknown)[],
  asked: [] as { id: string; answer: (v: unknown) => void }[],
  upserts: [] as Record<string, unknown>[],
  current: 'A' as string | null,
  audio: [] as (() => void)[],
  signOut: null as null | (() => unknown),
}));
const session = (id: string) => ({ user: { id, email: `${id}@example.test`, user_metadata: {} } });
vi.mock('../supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (e: string, s: unknown) => unknown) => {
        h.onAuth.push(cb);
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from: () => ({
      select: () => ({ eq: (_c: string, id: string) => ({ single: () => new Promise((answer) => { h.asked.push({ id, answer }); }) }) }),
      upsert: (row: Record<string, unknown>) => {
        h.upserts.push(row);
        return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
      },
    }),
  },
  getSafeUser: async () => ({ data: { user: h.current ? session(h.current).user : null } }),
  getSessionOfflineSafe: async () => ({ session: session('A'), offline: false }),
  signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn(async () => ({ error: null })), resetPassword: vi.fn(),
  signInWithOAuth: vi.fn(), updatePasswordWithToken: vi.fn(), RECOVERY_FLAG: 'recovery',
}));
vi.mock('../services/presence', () => ({ cleanupPresence: vi.fn() }));
vi.mock('../services/pushNotifications', () => ({ flushQueuedPushRevocations: vi.fn(async () => 0), forgetPushAccount: vi.fn(async () => {}), subscribeToPush: vi.fn(), unregisterPushToken: vi.fn(async () => {}) }));
vi.mock('../services/appBadge', () => ({ syncAppBadge: vi.fn() }));
vi.mock('../stageBleNative', () => ({ clearStageCache: vi.fn(), setStageCacheUser: vi.fn() }));
vi.mock('../regiaAudio', () => ({ clearDownloadedAudio: () => new Promise<void>((r) => { h.audio.push(r); }), finishPendingAudioCleanup: async () => {}, legacyAudioSignedIn: async () => {} }));
vi.mock('../appPresence', () => ({ reportAppPresence: vi.fn() }));
vi.mock('../signupSource', () => ({ recordSignupSourceOnce: vi.fn(async () => {}) }));

import { AuthProvider, useAuth } from '../AuthContext';

const Shown = () => {
  const { user, profile, signOut } = useAuth();
  h.signOut = signOut;
  return <p data-testid="shown">{`${user?.id ?? 'nobody'}: ${profile?.full_name ?? 'no profile'}`}</p>;
};
const shown = () => screen.getByTestId('shown').textContent;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
const event = async (e: string, id: string | null) => {
  h.current = id;
  await act(async () => { h.onAuth.forEach((cb) => void cb(e, id ? session(id) : null)); });
  await settle();
};
const answerFor = async (id: string, v: unknown) => {
  h.asked.filter((a) => a.id === id).forEach((a) => a.answer(v));
  await settle();
};
const row = (id: string, full_name: string) => ({ data: { id, full_name, email: '' }, error: null });

beforeEach(async () => {
  localStorage.clear();
  Object.assign(h, { onAuth: [], asked: [], upserts: [], current: 'A', audio: [], signOut: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<AuthProvider><Shown /></AuthProvider>);
  await settle();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a profile asked for another account', () => {
  it('answered after A signed out and B signed in: B never gets A’s name', async () => {
    await event('SIGNED_OUT', null);
    await event('SIGNED_IN', 'B');
    await answerFor('A', row('A', 'Lena Moss'));
    expect(shown()).toBe('B: no profile');
    await answerFor('B', row('B', 'Omar Reyes'));
    expect(shown()).toBe('B: Omar Reyes');
  });

  it('B signs in over A and B’s profile doesn’t load: A’s profile is gone all the same', async () => {
    await answerFor('A', row('A', 'Lena Moss'));
    expect(shown()).toBe('A: Lena Moss');
    await event('SIGNED_IN', 'B');
    await answerFor('B', { data: null, error: { code: '500', message: 'down' } });
    expect(shown()).toBe('B: no profile');
  });

  it('A’s row not visible any more under B’s session: B’s own profile is not written over', async () => {
    await event('SIGNED_IN', 'B');
    await answerFor('A', { data: null, error: { code: 'PGRST116', message: 'no rows' } });
    expect(h.upserts).toEqual([]);
  });

  it('a new account with no row yet still gets one', async () => {
    await answerFor('A', { data: null, error: { code: 'PGRST116', message: 'no rows' } });
    expect(h.upserts.length).toBeGreaterThan(0);
    expect(h.upserts.every((u) => u.id === 'A')).toBe(true);
  });
});

describe('a sign-out still finishing when B signs in', () => {
  it('doesn’t sign B out, nor empty what B’s device just kept', async () => {
    let done: Promise<unknown> = Promise.resolve();
    localStorage.setItem('bw:A:global:songs', '[1]');
    await act(async () => { done = Promise.resolve(h.signOut?.()); await vi.waitFor(() => expect(h.audio.length).toBeGreaterThan(0), { timeout: 4000 }); });
    await event('SIGNED_OUT', null);
    await event('SIGNED_IN', 'B');
    localStorage.setItem('bw:B:global:songs', '[2]');
    await act(async () => { h.audio.forEach((go) => go()); await done; });
    expect(shown()).toBe('B: no profile');
    expect(localStorage.getItem('bw:B:global:songs')).toBe('[2]');
    expect(localStorage.getItem('bw:A:global:songs')).toBeNull();
  }, 15_000);

  it('the same person back in before the sign-out has answered: stays in', async () => {
    const { signOut } = await import('../supabase');
    vi.mocked(signOut).mockImplementationOnce((async () => {
      h.onAuth.forEach((cb) => void cb('SIGNED_OUT', null));
      h.onAuth.forEach((cb) => void cb('SIGNED_IN', session('A')));
      return { error: null };
    }) as never);
    let done: Promise<unknown> = Promise.resolve();
    await act(async () => { done = Promise.resolve(h.signOut?.()); await vi.waitFor(() => expect(h.audio.length).toBeGreaterThan(0), { timeout: 4000 }); });
    await settle();
    await act(async () => { h.audio.forEach((go) => go()); await done; });
    expect(shown()).toBe('A: no profile');
  }, 15_000);
});
