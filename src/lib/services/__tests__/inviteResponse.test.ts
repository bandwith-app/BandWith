import { describe, it, expect, vi, beforeEach } from 'vitest';

const lookup = vi.fn();
const respond = vi.fn();

vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: () => lookup() };
  return { supabase: { from: () => chain } };
});
vi.mock('../events', () => ({ respondToEventInvite: (...a: unknown[]) => respond(...a) }));
const forget = vi.fn();
vi.mock('@/lib/offline/rsvpQueue', () => ({ forgetWaitingAnswers: (...a: unknown[]) => forget(...a) }));

import { respondToOwnInvite, InviteResponseError, inviteSettled } from '../inviteResponse';

beforeEach(() => {
  lookup.mockReset().mockResolvedValue({ data: { id: 'em-1', status: 'invited' }, error: null });
  respond.mockReset().mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
  forget.mockReset().mockResolvedValue(undefined);
});

describe('respondToOwnInvite', () => {
  it('saves the answer on the member row', async () => {
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).resolves.toEqual({ changed: true, previous: 'invited' });
    expect(respond).toHaveBeenCalledWith('em-1', 'confirmed');
  });

  it('writes nothing and reports no change when that was already the answer', async () => {
    lookup.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).resolves.toEqual({ changed: false, previous: 'confirmed' });
    expect(respond).not.toHaveBeenCalled();
  });

  // UX audit B-13: the previous answer decides "dropped out" vs "can't make it".
  it('changing the answer is a change, and says what it was before', async () => {
    lookup.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'declined')).resolves.toEqual({ changed: true, previous: 'confirmed' });
  });

  it('fails when the lookup fails (offline), without a raw server message', async () => {
    lookup.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    await expect(respondToOwnInvite('ev-1', 'u1', 'declined')).rejects.toThrow('Could not send your RSVP. Please try again.');
    expect(respond).not.toHaveBeenCalled();
  });

  it('fails when the user is no longer on the event', async () => {
    lookup.mockResolvedValue({ data: null, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toBeInstanceOf(InviteResponseError);
  });

  // Codex delta 12-17 M5: an answer saved from the inbox is the server's now; an older one
  // still waiting on the phone for signal must not follow and overwrite it.
  it('clears the answers waiting on this phone for that invite once saved, or already the answer', async () => {
    await respondToOwnInvite('ev-1', 'u1', 'confirmed');
    expect(forget).toHaveBeenCalledWith('ev-1', 'em-1');
    forget.mockClear();
    lookup.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
    await respondToOwnInvite('ev-1', 'u1', 'confirmed');
    expect(forget).toHaveBeenCalledWith('ev-1', 'em-1');
  });

  it('keeps them when nothing was saved', async () => {
    respond.mockResolvedValue({ data: null, error: new Error('permission denied') });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toBeInstanceOf(InviteResponseError);
    expect(forget).not.toHaveBeenCalled();
  });

  it('fails when the update saved nothing', async () => {
    respond.mockResolvedValue({ data: null, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toThrow('Could not send your RSVP. Please try again.');
    respond.mockResolvedValue({ data: null, error: new Error('permission denied') });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toThrow('Could not send your RSVP. Please try again.');
  });
});

describe('inviteSettled', () => {
  it('needs no answer once confirmed, declined or off the event', () => {
    expect(inviteSettled('confirmed')).toBe(true);
    expect(inviteSettled('declined')).toBe(true);
    expect(inviteSettled(null)).toBe(true);
    expect(inviteSettled('invited')).toBe(false);
    expect(inviteSettled('maybe')).toBe(false);
    expect(inviteSettled(undefined)).toBe(false);
  });
});
