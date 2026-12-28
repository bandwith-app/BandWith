/**
 * Notification prefs: batch save for the identity hub master toggle.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetUser = vi.fn();
const selectResults: Array<{ data: unknown; error: unknown }> = [];
const updateMock = vi.fn();
const demo = vi.hoisted(() => ({ on: false }));

vi.mock('@/lib/supabase', () => {
  const from = () => ({
    select: () => {
      const chain: any = {
        eq: () => chain,
        maybeSingle: () => Promise.resolve(selectResults.shift() ?? { data: null, error: null }),
      };
      return chain;
    },
    update: (values: unknown) => ({
      eq: () => Promise.resolve(updateMock(values) ?? { error: null }),
    }),
  });
  return { supabase: { from }, getSafeUser: () => mockGetUser(), get isDemoMode() { return demo.on; } };
});

import { loadNotificationPrefs, saveNotificationPrefs, saveNotificationPref, readLocalPref, inEurope, defaultPref, settleProductUpdatesDefault } from '../notificationPrefs';

beforeEach(() => {
  selectResults.length = 0;
  updateMock.mockReset();
  localStorage.clear();
  demo.on = false;
  mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
});

describe('saveNotificationPrefs', () => {
  it('saves push and email in one update, keeping other keys', async () => {
    selectResults.push({ data: { notification_preferences: { sms: false, push: true, email: true } }, error: null });
    const res = await saveNotificationPrefs({ push: false, email: false });
    expect(res.error).toBeNull();
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith({ notification_preferences: { sms: false, push: false, email: false } });
    expect(readLocalPref('push')).toBe(false);
    expect(readLocalPref('email')).toBe(false);
  });

  it('leaves the local cache untouched when the server rejects', async () => {
    selectResults.push({ data: { notification_preferences: {} }, error: null });
    updateMock.mockReturnValueOnce({ error: { message: 'permission denied' } });
    const res = await saveNotificationPrefs({ push: false, email: false });
    expect(res.error?.message).toBe('permission denied');
    expect(readLocalPref('push')).toBe(true);
    expect(readLocalPref('email')).toBe(true);
  });

  it('chat messages have their own key, on by default, apart from push (walk C10)', async () => {
    expect(readLocalPref('chat')).toBe(true);
    selectResults.push({ data: { notification_preferences: { push: true } }, error: null });
    await saveNotificationPref('chat', false);
    expect(updateMock).toHaveBeenCalledWith({ notification_preferences: { push: true, chat: false } });
    expect(readLocalPref('chat')).toBe(false);
    expect(readLocalPref('push')).toBe(true);
    selectResults.push({ data: { notification_preferences: { chat: true } }, error: null });
    expect(await loadNotificationPrefs()).toEqual({ chat: true });
    expect(readLocalPref('chat')).toBe(true);
  });

  it('product news has its own key, on by default', async () => {
    expect(readLocalPref('product_updates')).toBe(true);
    selectResults.push({ data: { notification_preferences: { email: true } }, error: null });
    await saveNotificationPref('product_updates', false);
    expect(updateMock).toHaveBeenCalledWith({ notification_preferences: { email: true, product_updates: false } });
    expect(readLocalPref('product_updates')).toBe(false);
    expect(readLocalPref('email')).toBe(true);
  });

  it('single-key helper still works', async () => {
    selectResults.push({ data: { notification_preferences: { push: true } }, error: null });
    await saveNotificationPref('email', false);
    expect(updateMock).toHaveBeenCalledWith({ notification_preferences: { push: true, email: false } });
  });
});

// UX audit W-10: product news is opt-in in Europe.
describe('product news in Europe', () => {
  it('Europe is read from the time zone', () => {
    expect(inEurope('Europe/Rome')).toBe(true);
    expect(inEurope('Europe/Madrid')).toBe(true);
    expect(inEurope('Atlantic/Canary')).toBe(true);
    expect(inEurope('America/New_York')).toBe(false);
    expect(inEurope('')).toBe(false);
  });

  it('never chosen: off in Europe, on elsewhere; push and email stay on', () => {
    expect(defaultPref('product_updates', 'Europe/Rome')).toBe(false);
    expect(defaultPref('product_updates', 'America/New_York')).toBe(true);
    expect(defaultPref('push', 'Europe/Rome')).toBe(true);
    expect(defaultPref('email', 'Europe/Rome')).toBe(true);
  });

  it('a European account with no choice yet is saved as off, once', async () => {
    selectResults.push({ data: { notification_preferences: { push: true } }, error: null });
    selectResults.push({ data: { notification_preferences: { push: true } }, error: null });
    await expect(settleProductUpdatesDefault('Europe/Rome')).resolves.toBe('saved');
    expect(updateMock).toHaveBeenCalledWith({ notification_preferences: { push: true, product_updates: false } });
  });

  it('a choice already made stays, and nothing changes outside Europe', async () => {
    selectResults.push({ data: { notification_preferences: { product_updates: true } }, error: null });
    await expect(settleProductUpdatesDefault('Europe/Rome')).resolves.toBe('kept');
    await expect(settleProductUpdatesDefault('America/New_York')).resolves.toBe('kept');
    expect(updateMock).not.toHaveBeenCalled();
  });

  // Codex audit 12-17 #7: offline at start-up the lookup failed, the answer
  // was "kept" and nothing tried again, so the server (065, 230) went on
  // treating the missing choice as yes.
  it('a lookup that fails says so, so the app tries again', async () => {
    selectResults.push({ data: null, error: { message: 'Failed to fetch' } });
    await expect(settleProductUpdatesDefault('Europe/Rome')).resolves.toBe('failed');
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('a save that fails says so too', async () => {
    selectResults.push({ data: { notification_preferences: {} }, error: null });
    selectResults.push({ data: { notification_preferences: {} }, error: null });
    updateMock.mockReturnValueOnce({ error: { message: 'Failed to fetch' } });
    await expect(settleProductUpdatesDefault('Europe/Rome')).resolves.toBe('failed');
  });

  it('the app tries again when the connection or the app comes back', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const at = src.indexOf('settleProductUpdatesDefault()');
    const block = src.slice(src.lastIndexOf('useEffect(', at), src.indexOf('}, [user?.id]);', at));
    expect(block).toMatch(/addEventListener\('online'/);
    expect(block).toMatch(/onAppResume\(/);
    expect(block).toMatch(/=== 'failed'/);
  });

  // The demo keeps its whole database in one localStorage entry: a write at
  // start-up would put back what another tab or a test just changed there
  // (e2e setRole). The demo profile gets no news anyway.
  it('the demo never saves it', async () => {
    demo.on = true;
    selectResults.push({ data: { notification_preferences: { push: true } }, error: null });
    await expect(settleProductUpdatesDefault('Europe/Rome')).resolves.toBe('kept');
    expect(updateMock).not.toHaveBeenCalled();
  });
});
