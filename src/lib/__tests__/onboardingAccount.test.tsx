import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

// The sign-up steps belong to the account that is on them. With somebody else
// signed in, A's name and phone were written into B's profile, kept as B's on
// the device, and A's band name would have become a band of B's.
const h = vi.hoisted(() => ({
  user: { id: 'A', email: 'a@example.test' } as { id: string; email: string } | null,
  writes: [] as { table: string; row: Record<string, unknown>; id?: unknown }[],
  accept: null as null | (() => void),
  tier: null as null | (() => void),
  holdTier: false,
  invited: [] as string[],
  sent: null as null | (() => void),
}));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ user: h.user, refreshProfile: async () => {} }) }));
vi.mock('../supabase', () => {
  const answer = { data: { sub_tier: 'single_band' }, error: null };
  const from = (table: string) => {
    const w: { table: string; row: Record<string, unknown>; id?: unknown } = { table, row: {} };
    const q: Record<string, unknown> = {
      select: () => q,
      single: () => (h.holdTier ? new Promise((r) => { h.tier = () => r(answer); }) : Promise.resolve(answer)),
      eq: (_c: string, v: unknown) => { w.id = v; return q; },
      update: (row: Record<string, unknown>) => { w.row = row; h.writes.push(w); return q; },
      upsert: (row: Record<string, unknown>) => { w.row = row; h.writes.push(w); return q; },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok),
    };
    return q;
  };
  return { supabase: { from }, getOnboardingProgress: vi.fn(), updateOnboardingProgress: vi.fn(async () => ({})), createOnboardingProgress: vi.fn() };
});
const createBand = vi.hoisted(() => vi.fn(async (b: { name: string }) => ({ data: { id: `band-${b.name}` }, error: null })));
vi.mock('../services/bands', () => ({ createBand, updateBand: vi.fn(async () => ({ error: null })), deleteBand: vi.fn(async () => ({ error: null })) }));
vi.mock('../onboardingBandLogo', () => ({ storeOnboardingBandLogo: vi.fn(async () => {}) }));
vi.mock('../services/invitations', () => ({
  acceptInvitation: vi.fn(() => new Promise<void>((r) => { h.accept = r; })),
  InviteError: class extends Error {},
  inviteErrorMessage: () => '',
  inviteToBand: vi.fn((i: { email: string }) => { h.invited.push(i.email); return new Promise((r) => { h.sent = () => r({ inviteUrl: null, emailSent: true }); }); }),
  parseInviteCode: vi.fn(),
  previewInvitation: vi.fn(),
}));

import { OnboardingProvider, useOnboarding } from '../OnboardingContext';
import { setDeviceAccount, __resetDeviceAccount } from '../deviceAccount';
import { ONBOARDING_RESUME_KEY } from '../onboardingResume';

const start = () => renderHook(() => useOnboarding(), { wrapper: ({ children }: { children: React.ReactNode }) => <OnboardingProvider>{children}</OnboardingProvider> });
type Hook = ReturnType<typeof start>;
const be = async (hook: Hook, id: string | null) => {
  setDeviceAccount(id);
  h.user = id ? { id, email: `${id}@example.test` } : null;
  await act(async () => { hook.rerender(); });
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
/** A made the band and typed who they are and whom to invite. */
const aHalfway = async (step: number) => {
  const hook = start();
  await act(async () => { hook.result.current.startOnboarding('creator'); });
  await act(async () => { await hook.result.current.saveBand({ name: 'Velvet Static' }); });
  await act(async () => {
    hook.result.current.setProfileData({ fullName: 'Lena Moss', instruments: ['bass'], phone: '555-0100' });
    hook.result.current.addInvite({ email: 'one@example.test', name: 'One' } as never);
    hook.result.current.addInvite({ email: 'two@example.test', name: 'Two' } as never);
    hook.result.current.goToStep(step);
  });
  return hook;
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(h, { user: { id: 'A', email: 'a@example.test' }, writes: [], accept: null, tier: null, holdTier: false, invited: [], sent: null });
  createBand.mockClear();
  __resetDeviceAccount();
  setDeviceAccount('A');
});
afterEach(() => {
  cleanup();
  __resetDeviceAccount();
});

describe('sign-up steps when somebody else signs in', () => {
  it('B signs in over A: A’s name and phone are not written into B’s profile, nor kept as B’s', async () => {
    const hook = await aHalfway(4);
    expect(h.writes.some((w) => w.id === 'A' && w.row.full_name === 'Lena Moss')).toBe(true);
    h.writes.length = 0;
    await be(hook, 'B');
    await settle();
    expect(h.writes).toEqual([]);
    expect(localStorage.getItem(ONBOARDING_RESUME_KEY) ?? '').not.toContain('Lena Moss');
    expect(hook.result.current).toMatchObject({ path: null, bandId: null, profileData: null, invites: [] });
  });

  it('A’s invites stop going out once B is in', async () => {
    const hook = await aHalfway(5);
    expect(h.invited).toEqual(['one@example.test']);
    await be(hook, 'B');
    await act(async () => { h.sent?.(); });
    await settle();
    expect(h.invited).toEqual(['one@example.test']);
    expect(hook.result.current.sentInvites).toEqual({});
  });

  it('A’s join answered after A signed out and B signed in: B has not "just joined"', async () => {
    const hook = start();
    await act(async () => { hook.result.current.startOnboarding('joiner'); hook.result.current.setInviteToken('tok'); });
    await act(async () => { void hook.result.current.joinEarly(); });
    await be(hook, null);
    await act(async () => { hook.result.current.resetOnboarding(); });
    await be(hook, 'B');
    await act(async () => { h.accept?.(); });
    await settle();
    expect(hook.result.current.joinedEarly).toBe(false);
  });

  it('A’s band on its way when B signs in: not made as B’s, and B can make their own', async () => {
    const hook = start();
    h.holdTier = true;
    await act(async () => { hook.result.current.startOnboarding('creator'); });
    await act(async () => { void hook.result.current.saveBand({ name: 'Velvet Static' }); });
    await be(hook, 'B');
    h.holdTier = false;
    await act(async () => { hook.result.current.startOnboarding('creator'); });
    await act(async () => { await Promise.race([hook.result.current.saveBand({ name: 'Harbor Lights' }), new Promise((r) => setTimeout(r, 20))]); });
    await act(async () => { h.tier?.(); });
    await settle();
    expect(createBand.mock.calls.map(([b]) => b.name)).toEqual(['Harbor Lights']);
    expect(hook.result.current.bandId).toBe('band-Harbor Lights');
  });

  it('an account made halfway through keeps what was typed before it', async () => {
    h.user = null;
    setDeviceAccount(null);
    const hook = start();
    await act(async () => { hook.result.current.startOnboarding('creator'); hook.result.current.setBandData({ name: 'The Lines' }); });
    await be(hook, 'N');
    expect(hook.result.current).toMatchObject({ path: 'creator', bandData: { name: 'The Lines' } });
  });
});
