import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';

// Main session, Dec 24: the files downloaded with a setlist after "Sign out", on a shared tablet.
const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-8222-222222222222';
const h = vi.hoisted(() => ({
  files: new Set<string>(),
  slow: 0,
  stuck: false,
  who: null as string | null,
  refused: false,
  /** How many times the change waiting was sent: the server never answers it. */
  tried: 0,
  events: [] as ((event: string, session: unknown) => unknown)[],
}));
const session = (id: string) => ({ user: { id, email: `${id[0]}@example.test` } });
const tell = (event: string, id: string | null) => Promise.all(h.events.map((f) => f(event, id && session(id))));

vi.mock('@capacitor/core', async (orig) => ({ ...(await orig<object>()), Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => false, getPlatform: () => 'ios' } }));
vi.mock('@capacitor/filesystem', () => {
  const missing = () => Object.assign(new Error('File does not exist.'), { code: 'OS-PLUG-FILE-0008' });
  const marks = new Set<string>();
  const under = (path: string) => [...h.files].filter((f) => f.startsWith(`${path}/`));
  return {
    Directory: { LibraryNoCloud: 'LIBRARY_NO_CLOUD' },
    Filesystem: {
      stat: async ({ path }: { path: string }) => {
        if (!marks.has(path) && !under(path).length) throw missing();
        return { size: 1 };
      },
      readdir: async ({ path }: { path: string }) => ({ files: [...new Set(under(path).map((f) => f.slice(path.length + 1).split('/')[0]))].map((name) => ({ name })) }),
      rmdir: async ({ path }: { path: string }) => {
        if (path.startsWith('live-pack')) await new Promise((r) => setTimeout(r, h.slow));
        if (h.stuck) throw new Error('busy');
        under(path).forEach((f) => h.files.delete(f));
      },
      writeFile: async ({ path }: { path: string }) => void marks.add(path),
      deleteFile: async ({ path }: { path: string }) => {
        if (!marks.delete(path)) throw new Error('busy');
      },
    },
  };
});
const chain: Record<string, unknown> = {};
for (const m of ['select', 'eq', 'update', 'insert', 'upsert', 'in']) chain[m] = () => chain;
chain.single = async () => ({ data: null, error: null });
chain.maybeSingle = chain.single;
const down: Record<string, unknown> = {};
for (const m of ['select', 'eq']) down[m] = () => down;
down.single = async () => ({ data: null, error: new TypeError('Failed to fetch') });
down.maybeSingle = down.single;
const events = { ...chain, update: () => (h.tried++, down) };
vi.mock('../supabase', () => ({
  supabase: {
    from: (table: string) => (table === 'events' ? events : chain),
    rpc: async () => ({ data: null, error: null }),
    auth: {
      onAuthStateChange: (f: (event: string, session: unknown) => unknown) => {
        h.events.push(f);
        return { data: { subscription: { unsubscribe: () => (h.events = h.events.filter((x) => x !== f)) } } };
      },
      getSession: async () => ({ data: { session: h.who ? session(h.who) : null } }),
    },
  },
  getSafeUser: async () => null,
  getSessionOfflineSafe: async () => ({ session: h.who ? session(h.who) : null }),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: async () => {
    if (h.refused) return { error: new Error('no') };
    h.who = null;
    await tell('SIGNED_OUT', null);
    return { error: null };
  },
  resetPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  updatePassword: vi.fn(),
  updatePasswordWithToken: vi.fn(),
  RECOVERY_FLAG: 'bw_recovery',
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove: () => {} }), getLaunchUrl: async () => null } }));
vi.mock('../services/biometric', () => ({ getQuickSignInOwner: async () => null, updateStoredSession: async () => {} }));
vi.mock('../services/presence', () => ({ cleanupPresence: () => {} }));
vi.mock('../services/pushNotifications', () => ({
  unregisterPushToken: async () => {},
  flushQueuedPushRevocations: async () => {},
  forgetPushAccount: async () => {},
  subscribeToPush: async () => {},
}));
vi.mock('../services/appBadge', () => ({ syncAppBadge: () => {} }));
vi.mock('../regiaAudio', () => ({ clearDownloadedAudio: async () => {}, finishPendingAudioCleanup: async () => {}, legacyAudioSignedIn: async () => {} }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async () => null, safeName: (n: string) => n }));

import { AuthProvider, useAuth } from '../AuthContext';
import { __resetDeviceAccount } from '../deviceAccount';
import { getOfflineItem, setOfflineItem } from '../offline/storage';
// Loaded whole before the first test. AuthContext asks for it while it runs, and the test runner then gave
// the sign-out half of it at times: nothing was sent, and the test was green for that.
import '../offline/syncQueue';

const chart = (who: string) => `live-pack/${who}/f1-chart.pdf`;
const words = (who: string) => `bw:${who}:band:live_pack:e1`;
const unsent = (who: string) => `bw:offline_queue:${who}`;
/** A change as the app keeps it: a gig's new title, made with no signal. */
const CHANGE = { id: 'm1', type: 'update_event', timestamp: 1, retryCount: 0, payload: { eventId: 'e1', updates: { title: 'Rooftop Session' } } };
const keep = async (who: string) => {
  h.files.add(chart(who));
  await setOfflineItem(words(who), { songs: [1] });
  await setOfflineItem(unsent(who), [CHANGE]);
};
let auth!: ReturnType<typeof useAuth>;
const Probe = () => {
  auth = useAuth();
  return null;
};
const settle = (ms = 60) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
/** The app opens with `who` signed in (null: nobody). */
const openApp = async (who: string | null) => {
  cleanup();
  __resetDeviceAccount();
  h.who = who;
  render(<AuthProvider><Probe /></AuthProvider>);
  await waitFor(() => expect(auth.loading).toBe(false));
  await settle();
};
const signIn = (who: string) =>
  act(async () => {
    h.who = who;
    await tell('SIGNED_IN', who);
    await new Promise((r) => setTimeout(r, 60));
  });

beforeEach(() => {
  localStorage.clear();
  h.files.clear();
  __resetDeviceAccount();
  Object.assign(h, { slow: 0, stuck: false, refused: false, tried: 0, events: [] });
});
afterEach(async () => {
  cleanup();
  // What a test left running ends before the next one.
  await new Promise((r) => setTimeout(r, 400));
});

describe('signing out takes the band’s things off this device', () => {
  it('its charts are gone when the sign-out ends (the page is left right after), its changes not sent stay', async () => {
    await keep(A);
    await openApp(A);
    expect([...h.files]).toEqual([chart(A)]);
    h.slow = 300;
    await act(async () => void (await auth.signOut()));
    expect(h.tried).toBe(1);
    expect([...h.files]).toEqual([]);
    expect(await getOfflineItem(words(A))).toBeNull();
    expect(await getOfflineItem(unsent(A))).toEqual([CHANGE]);
  });

  it('closed halfway, then another person signs in: the first one’s charts go, the second one’s stay', async () => {
    await keep(A);
    await openApp(A);
    h.stuck = true;
    await act(async () => void (await auth.signOut()));
    expect([...h.files]).toEqual([chart(A)]);
    h.stuck = false;
    h.files.add(chart(B));
    await openApp(B);
    expect([...h.files]).toEqual([chart(B)]);
  });

  it('another person signs in with no sign-out in between: the same', async () => {
    await keep(A);
    await openApp(A);
    await signIn(B);
    expect([...h.files]).toEqual([]);
    expect(await getOfflineItem(words(A))).toBeNull();
    expect(await getOfflineItem(unsent(A))).toEqual([CHANGE]);
  });

  it('the server ended the session: as a sign-out, the changes not sent stay', async () => {
    await keep(A);
    await openApp(A);
    await act(async () => {
      h.who = null;
      await tell('SIGNED_OUT', null);
    });
    await settle();
    expect([...h.files]).toEqual([]);
    expect(await getOfflineItem(words(A))).toBeNull();
    expect(await getOfflineItem(unsent(A))).toEqual([CHANGE]);
  });

  it('a start that finds no session, with nobody signed out: the copies for the gig stay', async () => {
    await keep(A);
    await openApp(null);
    expect([...h.files]).toEqual([chart(A)]);
    expect(await getOfflineItem(words(A))).toEqual({ songs: [1] });
    await openApp(A);
    expect([...h.files]).toEqual([chart(A)]);
  });

  it('nobody signed in, and an old session is refused (Face ID): the copies stay', async () => {
    await keep(A);
    await openApp(null);
    await act(async () => void (await tell('SIGNED_OUT', null)));
    await settle();
    expect([...h.files]).toEqual([chart(A)]);
    expect(await getOfflineItem(words(A))).toEqual({ songs: [1] });
  });

  it('a sign-out that fails takes nothing, not even at the next opening', async () => {
    await keep(A);
    await openApp(A);
    h.refused = true;
    await act(async () => void (await auth.signOut()));
    await openApp(null);
    expect([...h.files]).toEqual([chart(A)]);
  });
});
