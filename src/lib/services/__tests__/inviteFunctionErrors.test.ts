/**
 * Dec 20 feedback 207 and 203: the invite-member function's refusals are read
 * from its JSON body (never "Edge Function returned a non-2xx status code"),
 * and a failed read of my invites is an error, not "no invites".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRpc = vi.fn();
const mockInvoke = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args?: unknown) => mockRpc(fn, args),
    functions: { invoke: (name: string, opts: unknown) => mockInvoke(name, opts) },
  },
}));
vi.mock('../email', () => ({ sendOnboardingInviteEmail: vi.fn(async () => ({ success: true, error: null })) }));

import { AlreadyInBandError, getMyPendingInvitations, inviteToBand } from '../invitations';
import { userMessage } from '@/lib/userError';

/** What supabase-js hands back for a non-2xx answer: the Response on `context`. */
const httpError = (status: number, body: unknown) => {
  const e = new Error('Edge Function returned a non-2xx status code') as Error & { context: Response };
  e.name = 'FunctionsHttpError';
  e.context = new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  return e;
};

const fallback = 'We couldn’t send the invite. Try again.';

beforeEach(() => {
  mockInvoke.mockReset();
  mockRpc.mockReset();
});

describe('inviteToBand: the function’s answer in words (207)', () => {
  it('409 already a member: its own error, never the library text', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: httpError(409, { success: false, error: 'Already a member of this band' }) });
    const err = await inviteToBand({ bandId: 'b', email: 'marta@example.com' }).catch((e) => e);
    expect(err).toBeInstanceOf(AlreadyInBandError);
    expect(userMessage(err, fallback)).not.toMatch(/Edge Function|non-2xx/);
  });

  it('403: only band admins', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: httpError(403, { success: false, error: 'Only band admins can do this' }) });
    const err = await inviteToBand({ bandId: 'b', email: 'marta@example.com' }).catch((e) => e);
    expect(userMessage(err, 'Not sent')).toBe('Not sent. Only band admins can do this.');
  });

  it('an account being deleted (409 with its hint)', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: httpError(409, { success: false, code: 'account_being_deleted', hint: 'account_being_deleted', error: 'Your account is being deleted.' }),
    });
    const err = await inviteToBand({ bandId: 'b', email: 'marta@example.com' }).catch((e) => e);
    expect(userMessage(err, 'Not sent')).toBe('Not sent. Your account is being deleted.');
  });

  it('no connection: says so', async () => {
    const e = new Error('Failed to send a request to the Edge Function');
    e.name = 'FunctionsFetchError';
    mockInvoke.mockResolvedValue({ data: null, error: e });
    const err = await inviteToBand({ bandId: 'b', email: 'marta@example.com' }).catch((x) => x);
    expect(userMessage(err, 'Not sent')).toBe('Not sent. Check your connection and try again.');
  });

  it('anything else: the fallback, never the server text', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: httpError(500, { success: false, error: 'Internal error' }) });
    const err = await inviteToBand({ bandId: 'b', email: 'marta@example.com' }).catch((x) => x);
    const text = userMessage(err, 'Not sent');
    expect(text).toBe('Not sent. Try again.');
  });
});

describe('getMyPendingInvitations (203)', () => {
  it('a failed read throws instead of answering "no invites"', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    await expect(getMyPendingInvitations()).rejects.toBeTruthy();
  });

  it('a read that worked and found none is []', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    await expect(getMyPendingInvitations()).resolves.toEqual([]);
  });
});
