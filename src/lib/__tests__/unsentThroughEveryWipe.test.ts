import { beforeEach, describe, expect, it, vi } from 'vitest';

// Dec 27: a sign-out keeps each account's unsent changes. Two ways out still took them off the device:
// the sign-out that broke halfway put them back from memory, and a deleted account's took everybody's.
const h = vi.hoisted(() => ({ cleared: () => {}, closed: null as Promise<void> | null, unreadable: '' }));
vi.mock('../regiaAudio', () => ({ clearDownloadedAudio: async () => {} }));
vi.mock('../stageBleNative', () => ({ clearStageCache: () => {} }));
vi.mock('../offline/storage', async (orig) => {
  const real = await orig<typeof import('../offline/storage')>();
  return {
    ...real,
    clearOfflineCache: async (...a: Parameters<typeof real.clearOfflineCache>) => {
      await real.clearOfflineCache(...a);
      h.cleared();
      await h.closed;
    },
    getOfflineItem: async (k: string) => (k === h.unreadable ? null : real.getOfflineItem(k)),
  };
});
import { installIdbStub } from '../offline/__tests__/idbStub';
const device = installIdbStub();
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { KEPT_QUEUE_PREFIX } from '../offline/syncQueue';
import { wipeAfterFailedSignOut } from '../signOutWipe';
import { supabase } from '../supabase';
import { clearThisDevice } from '../useDeletionSignOut';

const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-8222-222222222222';
const queue = (who: string) => `bw:offline_queue:${who}`;
const change = (id: string) => [{ id, type: 'update_event', timestamp: 1, retryCount: 0, payload: { eventId: 'g1', updates: { title: 'Rooftop Session' } } }];
const words = `bw:${A}:band:live_pack:e1`;

beforeEach(() => {
  localStorage.clear();
  device.clear();
  __resetDeviceAccount();
  Object.assign(h, { cleared: () => {}, closed: null, unreadable: '' });
  vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: null });
  device.set(queue(A), change('a'));
  device.set(queue(B), change('b'));
  device.set(`${KEPT_QUEUE_PREFIX}${A}`, change('kept'));
  device.set(words, { songs: [1] });
  localStorage.setItem(`bw:live_outbox:${A}`, '[{"kind":"noteDelete","id":"x"}]');
});

describe('changes not sent yet, a sign-out that broke halfway', () => {
  it('the app closed right after the copies went: they are all still there', async () => {
    // Nothing of it runs after the clear, until the test has looked.
    let end = () => {};
    h.closed = new Promise((r) => (end = r));
    const cleared = new Promise<void>((r) => (h.cleared = r));
    const wipe = wipeAfterFailedSignOut();
    await cleared;
    expect(device.has(words)).toBe(false);
    expect(device.get(queue(A))).toEqual(change('a'));
    expect(device.get(queue(B))).toEqual(change('b'));
    expect(device.get(`${KEPT_QUEUE_PREFIX}${A}`)).toEqual(change('kept'));
    expect(localStorage.getItem(`bw:live_outbox:${A}`)).toContain('noteDelete');
    end();
    await wipe;
  });

  it('a queue that can’t be read at that moment stays too', async () => {
    h.unreadable = queue(A);
    await wipeAfterFailedSignOut();
    expect(device.has(words)).toBe(false);
    expect(device.get(queue(A))).toEqual(change('a'));
  });

  it('what was sent while it ran doesn’t come back', async () => {
    h.cleared = () => localStorage.setItem(`bw:live_outbox:${A}`, '[]');
    await wipeAfterFailedSignOut();
    expect(localStorage.getItem(`bw:live_outbox:${A}`)).toBe('[]');
  });
});

it('a deleted account leaves a shared tablet: its changes go, the other person’s stay', async () => {
  device.set(`${KEPT_QUEUE_PREFIX}${B}`, change('kept b'));
  setDeviceAccount(A);
  localStorage.setItem(`bw:live_refused:${A}`, '[1]');
  localStorage.setItem(`bw:live_refused:${B}`, '[2]');
  await clearThisDevice(A);
  expect(localStorage.getItem(`bw:live_refused:${A}`)).toBeNull();
  expect(localStorage.getItem(`bw:live_refused:${B}`)).toBe('[2]');
  expect(device.has(`${KEPT_QUEUE_PREFIX}${A}`)).toBe(false);
  expect(device.get(`${KEPT_QUEUE_PREFIX}${B}`)).toEqual(change('kept b'));
  expect(device.has(queue(A))).toBe(false);
  expect(localStorage.getItem(`bw:live_outbox:${A}`)).toBeNull();
  expect(device.has(words)).toBe(false);
  expect(device.get(queue(B))).toEqual(change('b'));
});

it('somebody else signed in while it was being cleared: still only the deleted account’s go', async () => {
  device.set(`${KEPT_QUEUE_PREFIX}${B}`, change('kept b'));
  setDeviceAccount(B);
  await clearThisDevice(A);
  expect(device.has(queue(A))).toBe(false);
  expect(device.has(`${KEPT_QUEUE_PREFIX}${A}`)).toBe(false);
  expect(device.get(queue(B))).toEqual(change('b'));
  expect(device.get(`${KEPT_QUEUE_PREFIX}${B}`)).toEqual(change('kept b'));
});
