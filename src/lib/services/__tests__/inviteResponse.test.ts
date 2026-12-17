import { describe, it, expect, vi, beforeEach } from 'vitest';

const lookup = vi.fn();
const respond = vi.fn();

vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: () => lookup() };
  return { supabase: { from: () => chain } };
});
const rpc = vi.fn();
vi.mock('../events', () => ({ respondToEventInvite: (...a: unknown[]) => respond(...a), answerOwnInvite: (...a: unknown[]) => rpc(...a) }));
const forget = vi.fn();
vi.mock('@/lib/offline/rsvpQueue', () => ({ forgetWaitingAnswers: (...a: unknown[]) => forget(...a) }));

import { respondToOwnInvite, InviteResponseError, inviteSettled } from '../inviteResponse';

beforeEach(() => {
  lookup.mockReset().mockResolvedValue({ data: { id: 'em-1', status: 'invited' }, error: null });
  respond.mockReset().mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
  forget.mockReset().mockResolvedValue(undefined);
  // Before 265 is on the server: the lookup, then the update, as before.
  rpc.mockReset().mockResolvedValue({ data: null, error: { code: 'PGRST202' }, missing: true });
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

// Codex delta 12-17 H12 (265): from the inbox, the answer is written by the server only if the
// event is still on the day and time the sheet showed.
describe('respondToOwnInvite with 265 on the server', () => {
  const shown = { date: '2099-06-12', time: '21:00' };

  it('sends what the sheet showed and says what changed', async () => {
    rpc.mockResolvedValue({ data: { result: 'saved', previous: 'pending', member: { id: 'em-1', status: 'confirmed' } }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toEqual({ changed: true, previous: 'pending' });
    expect(rpc).toHaveBeenCalledWith('ev-1', 'confirmed', { day: '2099-06-12', start: '21:00' });
    expect(lookup).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
    expect(forget).toHaveBeenCalledWith('ev-1', 'em-1');
  });

  it('the event moved since: nothing saved, the member is told to answer again', async () => {
    rpc.mockResolvedValue({ data: { result: 'moved' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toThrow('moved to a new date');
    expect(forget).not.toHaveBeenCalled();
  });

  it('already the answer: no change; off the event: refused', async () => {
    rpc.mockResolvedValue({ data: { result: 'unchanged', previous: 'confirmed', member: { id: 'em-1' } }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).resolves.toEqual({ changed: false, previous: 'confirmed' });
    expect(rpc).toHaveBeenLastCalledWith('ev-1', 'confirmed', {});
    rpc.mockResolvedValue({ data: { result: 'not_on_event' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toBeInstanceOf(InviteResponseError);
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
