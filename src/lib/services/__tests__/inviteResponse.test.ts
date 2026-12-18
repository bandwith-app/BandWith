import { describe, it, expect, vi, beforeEach } from 'vitest';

const lookup = vi.fn();
const respond = vi.fn();

vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, maybeSingle: () => lookup() };
  return { supabase: { from: () => chain } };
});
const rpc = vi.fn();
const readRow = vi.fn();
vi.mock('../events', () => ({
  respondToEventInvite: (...a: unknown[]) => respond(...a),
  answerOwnInvite: (...a: unknown[]) => rpc(...a),
  readOwnAnswerRow: (...a: unknown[]) => readRow(...a),
}));
const forget = vi.fn();
const waiting = vi.fn();
const remember = vi.fn();
let nextId = 0;
vi.mock('@/lib/offline/rsvpQueue', () => ({
  forgetAnswers: (...a: unknown[]) => forget(...a),
  waitingAnswers: (...a: unknown[]) => waiting(...a),
  newAnswerRequestId: () => `req-${++nextId}`,
}));
// Stored on the phone (kept across a restart): a plain map here.
const stored = new Map<string, string>();
const ownIds: string[] = [];
vi.mock('@/lib/offline/syncQueue', () => ({
  rememberOwnAnswerRequest: (...a: unknown[]) => remember(...a),
  ownAnswerRequests: async () => [...ownIds],
  unansweredRequest: async (k: string) => stored.get(k),
  setUnansweredRequest: async (k: string, id: string | null) => { if (id) stored.set(k, id); else stored.delete(k); },
}));

import { respondToOwnInvite, InviteResponseError, inviteSettled } from '../inviteResponse';

beforeEach(() => {
  lookup.mockReset().mockResolvedValue({ data: { id: 'em-1', status: 'invited' }, error: null });
  respond.mockReset().mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
  forget.mockReset().mockResolvedValue(undefined);
  waiting.mockReset().mockResolvedValue(['q-old']);
  remember.mockReset().mockResolvedValue(undefined);
  readRow.mockReset().mockResolvedValue({ data: { id: 'em-1', responded_at: '2099-06-01T10:00:00.123456+00:00', created_at: null }, error: null });
  stored.clear();
  ownIds.length = 0;
  // Before 265 is on the server: the lookup, then the update, as before.
  rpc.mockReset().mockResolvedValue({ data: null, error: { code: 'PGRST202' }, missing: true });
});

// Read from the event (the calendar, or the server's row): the only day answered for (rev2 #1).
const ev = { date: '2099-06-12', time: '21:00', source: 'event' as const };

describe('respondToOwnInvite', () => {
  it('saves the answer on the member row', async () => {
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).resolves.toEqual({ changed: true, previous: 'invited' });
    expect(respond).toHaveBeenCalledWith('em-1', 'confirmed');
  });

  it('writes nothing and reports no change when that was already the answer', async () => {
    lookup.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).resolves.toEqual({ changed: false, previous: 'confirmed' });
    expect(respond).not.toHaveBeenCalled();
  });

  // UX audit B-13: the previous answer decides "dropped out" vs "can't make it".
  it('changing the answer is a change, and says what it was before', async () => {
    lookup.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'declined', ev)).resolves.toEqual({ changed: true, previous: 'confirmed' });
  });

  it('fails when the lookup fails (offline), without a raw server message', async () => {
    lookup.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    await expect(respondToOwnInvite('ev-1', 'u1', 'declined', ev)).rejects.toThrow('Could not send your RSVP. Please try again.');
    expect(respond).not.toHaveBeenCalled();
  });

  it('fails when the user is no longer on the event', async () => {
    lookup.mockResolvedValue({ data: null, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toBeInstanceOf(InviteResponseError);
  });

  // Codex delta 12-17 M5: an answer saved from the inbox is the server's now; an older one
  // still waiting on the phone for signal must not follow and overwrite it.
  it('clears the answers waiting on this phone for that invite once saved, or already the answer', async () => {
    await respondToOwnInvite('ev-1', 'u1', 'confirmed', ev);
    expect(forget).toHaveBeenCalledWith(['q-old']);
    forget.mockClear();
    lookup.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
    await respondToOwnInvite('ev-1', 'u1', 'confirmed', ev);
    expect(forget).toHaveBeenCalledWith(['q-old']);
  });

  it('keeps them when nothing was saved', async () => {
    respond.mockResolvedValue({ data: null, error: new Error('permission denied') });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toBeInstanceOf(InviteResponseError);
    expect(forget).not.toHaveBeenCalled();
  });

  it('fails when the update saved nothing', async () => {
    respond.mockResolvedValue({ data: null, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toThrow('Could not send your RSVP. Please try again.');
    respond.mockResolvedValue({ data: null, error: new Error('permission denied') });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toThrow('Could not send your RSVP. Please try again.');
  });
});

// Codex delta 12-17 H12 (265): from the inbox, the answer is written by the server only if the
// event is still on the day and time the sheet showed. Codex rev2 of #703: #1 #7 #8 #10.
describe('respondToOwnInvite with 265 on the server', () => {
  const shown = ev;
  const saved = (extra: Record<string, unknown> = {}) =>
    rpc.mockResolvedValue({ data: { result: 'saved', previous: 'pending', member: { id: 'em-1', status: 'confirmed' }, ...extra }, error: null });

  it('sends what the sheet showed, and the invitation answered, and says what changed', async () => {
    saved();
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown, { invitedAt: '2099-06-01T10:00:00Z' })).resolves.toEqual({ changed: true, previous: 'pending' });
    expect(rpc).toHaveBeenCalledWith('ev-1', 'confirmed', expect.objectContaining({ day: '2099-06-12', start: '21:00', invitedAt: '2099-06-01T10:00:00Z' }));
    expect(lookup).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
    // rev2 #8: only what was waiting before it was sent.
    expect(forget).toHaveBeenCalledWith(['q-old']);
    expect(waiting.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[0]);
    // The request is this phone's before it goes (a later answer kept here may follow it).
    expect(remember).toHaveBeenCalledWith('ev-1', rpc.mock.calls[0][2].requestId);
    expect(remember.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[0]);
  });

  it('rev2 #1: a day not read from the event (the notification copy, or none): nothing is sent', async () => {
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', { date: '2099-06-12', time: '21:00', source: 'notification' })).rejects.toBeInstanceOf(InviteResponseError);
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', { source: 'none' })).rejects.toBeInstanceOf(InviteResponseError);
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toBeInstanceOf(InviteResponseError);
    expect(rpc).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });

  it('the event moved since: nothing saved, the member is told to answer again', async () => {
    rpc.mockResolvedValue({ data: { result: 'moved' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toThrow('moved to a new date');
    expect(forget).not.toHaveBeenCalled();
  });

  it('rev2 #7: invited again since (another invitation): nothing saved, said', async () => {
    rpc.mockResolvedValue({ data: { result: 'replaced' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toThrow('the invitation changed since');
    expect(forget).not.toHaveBeenCalled();
  });

  it('rev3 #5 #10: over the row as read just before it, with the requests begun before it, for this account and series', async () => {
    saved();
    ownIds.push('r-before');
    const series = { repeats: true as const, anchor: '2099-06-05', rule: { frequency: 'weekly' } };
    await respondToOwnInvite('ev-1', 'u1', 'confirmed', { ...shown, series });
    expect(readRow).toHaveBeenCalledWith('ev-1', { userId: 'u1' });
    expect(rpc.mock.calls[0][2]).toMatchObject({
      memberId: 'em-1', seenAt: '2099-06-01T10:00:00.123456+00:00', own: ['r-before'], user: 'u1', series,
    });
  });

  it('rev3 #8: the request whose reply was lost is kept on the phone: after a restart, the same one goes', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toBeInstanceOf(InviteResponseError);
    vi.resetModules();
    const fresh = await import('../inviteResponse');
    saved({ retry: true });
    await expect(fresh.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toEqual({ changed: true, previous: 'pending' });
    expect(rpc.mock.calls[1][2].requestId).toBe(rpc.mock.calls[0][2].requestId);
    expect(stored.size).toBe(0);
  });

  it('rev2 #10: the reply was lost: tried again, the same request goes, and a saved yes is told', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toBeInstanceOf(InviteResponseError);
    // The server had written it: sent again, it answers with what it answered then.
    saved({ retry: true });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toEqual({ changed: true, previous: 'pending' });
    expect(rpc.mock.calls[1][2].requestId).toBe(rpc.mock.calls[0][2].requestId);
    // A reply came: the next answer is a new request.
    saved();
    await respondToOwnInvite('ev-1', 'u1', 'confirmed', shown);
    expect(rpc.mock.calls[2][2].requestId).not.toBe(rpc.mock.calls[0][2].requestId);
  });

  it('already the answer: no change; off the event: refused', async () => {
    rpc.mockResolvedValue({ data: { result: 'unchanged', previous: 'confirmed', member: { id: 'em-1' } }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toEqual({ changed: false, previous: 'confirmed' });
    rpc.mockResolvedValue({ data: { result: 'not_on_event' }, error: null });
    await expect(respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toBeInstanceOf(InviteResponseError);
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
