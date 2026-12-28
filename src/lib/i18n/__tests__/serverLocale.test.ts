import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const update = vi.fn();
const eq = vi.fn();
const updateUser = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { updateUser: (v: unknown) => updateUser(v) },
    from: () => ({
      update: (v: unknown) => {
        update(v);
        return { eq: (...a: unknown[]) => eq(...a) };
      },
    }),
  },
}));

import { setLocalePref } from '../index';
import { useServerLocaleSync } from '../serverLocale';

describe('server language for pushes', () => {
  beforeEach(() => {
    update.mockReset();
    eq.mockReset().mockResolvedValue({ error: null });
    setLocalePref('it');
  });

  it('writes the app language once when the profile has another', async () => {
    const { rerender } = renderHook(({ lang }) => useServerLocaleSync('u1', lang), { initialProps: { lang: 'en' as string | null } });
    expect(update).toHaveBeenCalledWith({ preferred_language: 'it' });
    expect(eq).toHaveBeenCalledWith('id', 'u1');
    rerender({ lang: 'en' });
    expect(update).toHaveBeenCalledTimes(1);
    await act(async () => setLocalePref('de'));
    expect(update).toHaveBeenLastCalledWith({ preferred_language: 'de' });
  });

  it('writes the old language again when switching back to it', async () => {
    const { rerender } = renderHook(({ lang }) => useServerLocaleSync('u1', lang), { initialProps: { lang: 'en' as string | null } });
    expect(update).toHaveBeenLastCalledWith({ preferred_language: 'it' });
    // The profile in memory still says 'en' (not read again after the write).
    await act(async () => setLocalePref('en'));
    rerender({ lang: 'en' });
    expect(update).toHaveBeenLastCalledWith({ preferred_language: 'en' });
    expect(update).toHaveBeenCalledTimes(2);
    // Profile read again with the value we wrote: nothing more to send.
    rerender({ lang: 'en' });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('waits for the profile: no write while it loads (Claude #297 review), one after, none when it matches', () => {
    const { rerender } = renderHook(({ lang }) => useServerLocaleSync('u1', lang), { initialProps: { lang: undefined as string | null | undefined } });
    expect(update).not.toHaveBeenCalled();
    rerender({ lang: 'en' });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenLastCalledWith({ preferred_language: 'it' });
    const other = renderHook(({ lang }) => useServerLocaleSync('u2', lang), { initialProps: { lang: undefined as string | null | undefined } });
    other.rerender({ lang: 'it' });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('does nothing signed out or when it already matches', () => {
    renderHook(() => useServerLocaleSync(null, 'en'));
    renderHook(() => useServerLocaleSync('u1', 'it'));
    expect(update).not.toHaveBeenCalled();
  });
});

// Walk 2-I: the sign-in emails are written by Supabase from the account's own data.
describe('the language on the account, for the sign-in emails', () => {
  beforeEach(() => {
    updateUser.mockReset().mockResolvedValue({ error: null });
    update.mockReset();
    eq.mockReset().mockResolvedValue({ error: null });
    setLocalePref('it');
  });

  it('is written when the account has none or another, once, and again on a change in the app', async () => {
    const { rerender } = renderHook(({ meta }) => useServerLocaleSync('u1', 'it', meta), { initialProps: { meta: {} as Record<string, unknown> } });
    expect(updateUser).toHaveBeenCalledWith({ data: { language: 'it' } });
    rerender({ meta: {} });
    expect(updateUser).toHaveBeenCalledTimes(1);
    await act(async () => setLocalePref('de'));
    expect(updateUser).toHaveBeenLastCalledWith({ data: { language: 'de' } });
    // Back to the first one, the account in memory still without any.
    await act(async () => setLocalePref('it'));
    expect(updateUser).toHaveBeenLastCalledWith({ data: { language: 'it' } });
    expect(updateUser).toHaveBeenCalledTimes(3);
  });

  it('is left alone when it already says so, and without an account', () => {
    renderHook(() => useServerLocaleSync('u1', 'it', { language: 'it' }));
    renderHook(() => useServerLocaleSync(null, undefined, undefined));
    expect(updateUser).not.toHaveBeenCalled();
  });
});
