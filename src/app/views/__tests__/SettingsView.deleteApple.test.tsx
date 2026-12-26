/**
 * App Store guideline 5.1.1(v): deleting an account made with Sign in with
 * Apple. iPhone and iPad confirm with Apple's sheet and send its fresh code;
 * web and Android delete as before and say where to remove BandWith.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  platform: 'ios',
  confirm: vi.fn(),
  invoke: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  user: {} as Record<string, unknown>,
}));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, getPlatform: () => h.platform, isPluginAvailable: (n: string) => h.platform === 'ios' && n === 'BwAppleSignIn' },
    registerPlugin: (name: string, ...rest: unknown[]) =>
      name === 'BwAppleSignIn' ? { confirm: h.confirm, signIn: vi.fn() } : (real.registerPlugin as (...a: unknown[]) => unknown)(name, ...rest),
  };
});
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: h.user, signOut: h.signOut }),
  useOptionalAuth: () => ({ user: h.user }),
}));
vi.mock('@/lib/BandContext', () => {
  const band = { selectedBand: null, bands: [], refreshBands: async () => {} };
  return { useOptionalBand: () => band, useBand: () => band };
});
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/lib/supabase', async (orig) => {
  const real = await orig<typeof import('@/lib/supabase')>();
  return { ...real, supabase: new Proxy(real.supabase, { get: (t, k) => (k === 'functions' ? { invoke: h.invoke } : (t as never)[k]) }) };
});

import { SettingsView } from '@/app/views/SettingsView';
import { AppleAccountNotice } from '@/app/components/layout/AppleAccountNotice';

const appleUser = {
  id: 'me',
  email: 'me@example.com',
  app_metadata: { provider: 'apple', providers: ['apple'] },
  identities: [{ provider: 'apple', id: 'apple-1', identity_data: { sub: 'apple-1' } }],
};
const onClose = vi.fn();
const NOTICE = 'One last step with Apple';
const BY_HAND = /BandWith stays in your Apple Account until you remove it/;

const typeDelete = async () => {
  render(<><SettingsView onClose={onClose} initialSection="privacy" isAdmin /><AppleAccountNotice /></>);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete account?' });
  fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
  return dialog;
};
const tapDelete = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Delete' })); });
const sent = () => h.invoke.mock.calls.map((c) => (c[1] as { body: unknown }).body);

beforeEach(() => {
  h.platform = 'ios';
  h.user = appleUser;
  h.confirm.mockReset().mockResolvedValue({ status: 'confirmed', authorizationCode: 'c0de' });
  h.invoke.mockReset().mockResolvedValue({ data: { success: true, apple: 'revoked' }, error: null });
  h.signOut.mockClear();
  onClose.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Delete account with Sign in with Apple, on iPhone and iPad', () => {
  it('Apple confirms, the fresh code goes with the deletion, and that’s all', async () => {
    const dialog = await typeDelete();
    expect(dialog).toHaveTextContent('If Apple asks, confirm: BandWith is then removed from your Apple Account too.');
    // Read out with the dialog, like the rest of what will happen.
    expect(dialog).toHaveAccessibleDescription(/former member\. If Apple asks, confirm/);
    expect(h.confirm).not.toHaveBeenCalled();
    await tapDelete();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.confirm).toHaveBeenCalledWith({ user: 'apple-1' });
    expect(sent()).toEqual([{ confirm: 'DELETE', appleCode: 'c0de' }]);
    expect(h.signOut).toHaveBeenCalledWith({ discardPendingWrites: true });
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it.each([
    ['closed', () => h.confirm.mockResolvedValueOnce({ status: 'cancelled' })],
    ['failed', () => h.confirm.mockRejectedValueOnce(new Error('1000'))],
  ])('sheet %s: nothing is deleted, and trying again works', async (_n, sheet) => {
    sheet();
    await typeDelete();
    await tapDelete();
    expect(screen.getByRole('alert')).toHaveTextContent('Apple didn’t confirm, so nothing was deleted.');
    expect(h.invoke).not.toHaveBeenCalled();
    expect(h.signOut).not.toHaveBeenCalled();
    await tapDelete();
    await waitFor(() => expect(sent()).toEqual([{ confirm: 'DELETE', appleCode: 'c0de' }]));
  });

  it('never trapped: the account goes without Apple, then the app says where to remove BandWith', async () => {
    h.confirm.mockResolvedValue({ status: 'cancelled' });
    h.invoke.mockResolvedValue({ data: { success: true }, error: null });
    await typeDelete();
    await tapDelete();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Delete without Apple' })); });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([{ confirm: 'DELETE' }]);
    expect(await screen.findByText(NOTICE)).toBeTruthy();
  });

  it('"Delete without Apple" waits for the word DELETE, like Delete', async () => {
    h.confirm.mockResolvedValue({ status: 'cancelled' });
    await typeDelete();
    await tapDelete();
    const word = (value: string) => fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value } });
    const without = screen.getByRole('button', { name: 'Delete without Apple' });
    expect(without).toBeEnabled();
    word('DELET');
    expect(without).toBeDisabled();
    word('delete ');
    expect(without).toBeEnabled();
  });

  it.each([
    ['Apple did not answer the server, or its code had expired', { data: { success: true, apple: 'not_revoked' }, error: null }],
    ['a server that doesn’t do it yet', { data: { success: true }, error: null }],
    ['the deletion finishes in a few minutes', {
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'storage_not_ready', committed: true, apple: 'not_revoked' }), { status: 503 }) },
    }],
  ])('deleted, and told where to remove BandWith: %s', async (_n, answer) => {
    h.invoke.mockResolvedValue(answer);
    await typeDelete();
    await tapDelete();
    await waitFor(() => expect(h.signOut).toHaveBeenCalled());
    expect(await screen.findByText(NOTICE)).toBeTruthy();
  });

  it('this device is on another Apple Account: no sheet to answer, deleted and told', async () => {
    h.confirm.mockResolvedValue({ status: 'unavailable' });
    h.invoke.mockResolvedValue({ data: { success: true }, error: null });
    await typeDelete();
    await tapDelete();
    expect(await screen.findByText(NOTICE)).toBeTruthy();
    expect(sent()).toEqual([{ confirm: 'DELETE' }]);
  });

  it('a refused deletion stays on the screen, with no notice', async () => {
    h.invoke.mockResolvedValue({ data: null, error: { context: new Response('{}', { status: 500 }) } });
    await typeDelete();
    await tapDelete();
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t delete your account.');
    expect(h.signOut).not.toHaveBeenCalled();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe('everyone else', () => {
  it.each(['web', 'android'])('Apple account on %s: told before, deleted as before', async (platform) => {
    h.platform = platform;
    h.invoke.mockResolvedValue({ data: { success: true }, error: null });
    const dialog = await typeDelete();
    expect(dialog).toHaveTextContent(BY_HAND);
    expect(dialog).toHaveAccessibleDescription(BY_HAND);
    await tapDelete();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.confirm).not.toHaveBeenCalled();
    expect(sent()).toEqual([{ confirm: 'DELETE' }]);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('an account that never used Apple sees and does nothing new', async () => {
    h.user = { id: 'me', email: 'me@example.com', app_metadata: { provider: 'email', providers: ['email', 'google'] } };
    h.invoke.mockResolvedValue({ data: { success: true }, error: null });
    expect(await typeDelete()).not.toHaveTextContent(/Apple/);
    await tapDelete();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.confirm).not.toHaveBeenCalled();
    expect(sent()).toEqual([{ confirm: 'DELETE' }]);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
