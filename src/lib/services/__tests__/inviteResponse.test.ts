// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The inbox's answer (RSVP sheet, Going / Can't make it) goes the same way as Event Detail's
 * (rsvpQueue, Codex rev4 of #703): the real queue on this phone, the server mocked.
 */
const mocks = vi.hoisted(() => ({
  respond: vi.fn(),
  rpc: vi.fn(),
  readRow: vi.fn(),
}));
vi.mock('@/lib/services/events', () => ({
  respondToEventInvite: (...a: unknown[]) => mocks.respond(...a),
  answerOwnInvite: (...a: unknown[]) => mocks.rpc(...a),
  readOwnAnswerRow: (...a: unknown[]) => mocks.readRow(...a),
  getEventWhen: vi.fn(),
  getUserEventMembership: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
}));

type IR = typeof import('../inviteResponse');
type Q = typeof import('@/lib/offline/syncQueue');
type R = typeof import('@/lib/offline/rsvpQueue');
let ir: IR;
let q: Q;
let r: R;

const load = async () => {
  ir = await import('../inviteResponse');
  q = await import('@/lib/offline/syncQueue');
  r = await import('@/lib/offline/rsvpQueue');
  q.setOfflineQueueUser('u1');
};

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.respond.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed' }, error: null });
  mocks.readRow.mockResolvedValue({ data: { id: 'em-1', status: 'invited', responded_at: '2099-06-01T10:00:00.123456+00:00', created_at: null }, error: null });
  // Before 265 is on the server: the row read, then the update, as before.
  mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' }, missing: true });
  await load();
});

// Read from the event (the calendar, or the server's row): the only day answered for (rev2 #1).
const ev = { date: '2099-06-12', time: '21:00', source: 'event' as const };
const netError = () => new TypeError('Failed to fetch');
/** An answer kept on this phone from before, waiting for signal. */
const keepOld = async (status: 'confirmed' | 'declined' = 'declined') =>
  r.queueOwnInviteAnswer({ owner: 'u1', status, meta: { eventId: 'ev-1', date: '2099-06-12', startTime: '21:00', seenAt: null } });

describe('respondToOwnInvite', () => {
  it('saves the answer on the member row', async () => {
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).resolves.toEqual({ kind: 'sent', changed: true, previous: 'invited', requestId: undefined });
    expect(mocks.respond).toHaveBeenCalledWith('em-1', 'confirmed');
  });

  it('reports no change when that was already the answer', async () => {
    mocks.readRow.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed', responded_at: null, created_at: null }, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).resolves.toMatchObject({ kind: 'sent', changed: false, previous: 'confirmed' });
  });

  // UX audit B-13: the previous answer decides "dropped out" vs "can't make it".
  it('changing the answer is a change, and says what it was before', async () => {
    mocks.readRow.mockResolvedValue({ data: { id: 'em-1', status: 'confirmed', responded_at: null, created_at: null }, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'declined', ev)).resolves.toMatchObject({ kind: 'sent', changed: true, previous: 'confirmed' });
  });

  it('the row can\'t be read for a reason other than signal: refused, without a raw server message', async () => {
    mocks.readRow.mockResolvedValue({ data: null, error: { message: 'permission denied for table event_members', code: '42501' } });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'declined', ev)).rejects.toThrow('Could not send your RSVP. Please try again.');
    expect(mocks.respond).not.toHaveBeenCalled();
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('fails when the user is no longer on the event', async () => {
    mocks.readRow.mockResolvedValue({ data: null, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toBeInstanceOf(ir.InviteResponseError);
  });

  // Codex delta 12-17 M5: an answer saved from the inbox is the server's now; an older one
  // still waiting on the phone for signal must not follow and overwrite it.
  it('clears the answers waiting on this phone for that invite once saved', async () => {
    await keepOld();
    await ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('keeps them when nothing was saved', async () => {
    await keepOld();
    mocks.respond.mockResolvedValue({ data: null, error: new Error('permission denied') });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toBeInstanceOf(ir.InviteResponseError);
    expect((await r.pendingRsvps()).map((p) => p.status)).toEqual(['declined']);
  });

  it('fails when the update saved nothing', async () => {
    mocks.respond.mockResolvedValue({ data: null, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toThrow('You are no longer on this event');
    mocks.respond.mockResolvedValue({ data: null, error: new Error('permission denied') });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', ev)).rejects.toThrow('Could not send your RSVP. Please try again.');
  });
});

// Codex delta 12-17 H12 (265): from the inbox, the answer is written by the server only if the
// event is still on the day and time the sheet showed. Codex rev2 of #703: #1 #7 #8 #10.
describe('respondToOwnInvite with 265 on the server', () => {
  const shown = ev;
  const saved = (extra: Record<string, unknown> = {}) =>
    mocks.rpc.mockResolvedValue({ data: { result: 'saved', previous: 'pending', member: { id: 'em-1', status: 'confirmed' }, ...extra }, error: null });

  it('sends what the sheet showed, and the invitation answered, and says what changed', async () => {
    saved();
    await keepOld();
    const out = await ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown, { invitedAt: '2099-06-01T10:00:00Z' });
    expect(out).toEqual({ kind: 'sent', changed: true, previous: 'pending', requestId: mocks.rpc.mock.calls[0][2].requestId });
    expect(mocks.rpc).toHaveBeenCalledWith('ev-1', 'confirmed', expect.objectContaining({ day: '2099-06-12', start: '21:00', invitedAt: '2099-06-01T10:00:00Z' }));
    expect(mocks.respond).not.toHaveBeenCalled();
    // rev2 #8 / M5: what was waiting before it was sent is dropped once it is written.
    expect(await r.pendingRsvps()).toHaveLength(0);
    // The request is this phone's before it goes (a later answer kept here may follow it).
    expect(await q.ownAnswerRequests('ev-1', 'u1')).toContain(mocks.rpc.mock.calls[0][2].requestId);
  });

  it('rev2 #1: a day not read from the event (the notification copy, or none): nothing is sent', async () => {
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', { date: '2099-06-12', time: '21:00', source: 'notification' })).rejects.toBeInstanceOf(ir.InviteResponseError);
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', { source: 'none' })).rejects.toBeInstanceOf(ir.InviteResponseError);
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed')).rejects.toBeInstanceOf(ir.InviteResponseError);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.respond).not.toHaveBeenCalled();
  });

  it('the event moved since: nothing saved, the member is told to answer again', async () => {
    await keepOld();
    mocks.rpc.mockResolvedValue({ data: { result: 'moved', member: { id: 'em-1', status: 'pending' } }, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toThrow('moved to a new date');
    expect((await r.pendingRsvps()).map((p) => p.status)).toEqual(['declined']);
  });

  it('rev2 #7: invited again since (another invitation): nothing saved, said', async () => {
    mocks.rpc.mockResolvedValue({ data: { result: 'replaced', member: { id: 'em-2', status: 'pending' } }, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toThrow('the invitation changed since');
  });

  it('rev3 #5 #10: over the row as read just before it, with the requests begun before it, for this account and series', async () => {
    saved();
    await q.rememberOwnAnswerRequest('ev-1', 'r-before', 'u1');
    const series = { repeats: true as const, anchor: '2099-06-05', rule: { frequency: 'weekly' } };
    await ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', { ...shown, series });
    expect(mocks.readRow).toHaveBeenCalledWith('ev-1', { userId: 'u1' });
    expect(mocks.rpc.mock.calls[0][2]).toMatchObject({
      // rev6 #3: no copy of the row here: as for an invitation not answered yet, not the row read.
      memberId: 'em-1', seenAt: null, own: ['r-before'], user: 'u1', series,
    });
  });

  // rev4 #6: the reply was lost: kept on the phone with its request, and sent again as itself by
  // the next sync pass (after a restart too), whose first reply tells the admins.
  it('rev4 #6: a lost reply is kept and replayed as itself, after a restart too; its yes is told then', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: netError() });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown, { title: 'Friday at The Loft' })).resolves.toEqual({ kind: 'queued' });
    const first = mocks.rpc.mock.calls[0][2].requestId;
    expect((await r.pendingRsvps()).map((p) => p.requestId)).toEqual([first]);
    vi.resetModules();
    await load();
    saved({ retry: true });
    const res = await q.processSyncQueue();
    expect(mocks.rpc.mock.calls[1][2].requestId).toBe(first);
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ requestId: first, status: 'confirmed', title: 'Friday at The Loft', previousStatus: 'pending' })]);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  // rev2 #10, rev3 #8: answered again before the pass: the same request goes, and gets its first reply.
  it('rev2 #10: the reply was lost: tried again, the same request goes, and a saved yes is told', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: netError() });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toEqual({ kind: 'queued' });
    vi.resetModules();
    await load();
    saved({ retry: true });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toMatchObject({ kind: 'sent', changed: true, previous: 'pending' });
    expect(mocks.rpc.mock.calls[1][2].requestId).toBe(mocks.rpc.mock.calls[0][2].requestId);
    expect(await r.pendingRsvps()).toHaveLength(0);
    // A reply came: the next answer is a new request.
    saved();
    await ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown);
    expect(mocks.rpc.mock.calls[2][2].requestId).not.toBe(mocks.rpc.mock.calls[0][2].requestId);
  });

  // rev4 #6: closed before the reply came: the copy kept before it went is sent by the next pass.
  it('rev4 #6: the app closed while the answer was on its way: the next pass sends it as itself', async () => {
    mocks.rpc.mockImplementationOnce(() => new Promise(() => {}));
    void ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown);
    await vi.waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(1));
    const first = mocks.rpc.mock.calls[0][2].requestId;
    // A pass in this app leaves it alone while it is on its way.
    saved({ retry: true });
    expect((await q.processSyncQueue()).rsvpsSent).toEqual([]);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    // Restarted (the request never answered here): sent again as itself.
    vi.resetModules();
    await load();
    const res = await q.processSyncQueue();
    expect(mocks.rpc.mock.calls[1][2].requestId).toBe(first);
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ requestId: first, status: 'confirmed' })]);
  });

  it('already the answer: no change; off the event: refused', async () => {
    mocks.rpc.mockResolvedValue({ data: { result: 'unchanged', previous: 'confirmed', member: { id: 'em-1' } }, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).resolves.toMatchObject({ kind: 'sent', changed: false, previous: 'confirmed' });
    mocks.rpc.mockResolvedValue({ data: { result: 'not_on_event' }, error: null });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', shown)).rejects.toBeInstanceOf(ir.InviteResponseError);
  });
});

// Codex rev6 of #703 #3 #4: an inbox answer with no copy of the row on this phone is for an
// invitation not answered yet: checked against that, never against a row read later (another
// device's newer answer), and kept with it when the read dies on the network.
describe('rev6: inbox answer, no copy of the row', () => {
  const at = { date: '2099-06-12', time: '21:00', source: 'event' as const, series: { repeats: false } as const };
  it('#3 sent as for an invitation not answered yet, not the row read just before', async () => {
    mocks.rpc.mockResolvedValue({ data: { result: 'stale', previous: 'declined', member: { id: 'em-1', status: 'declined' } }, error: null });
    await ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', at).catch(() => {});
    expect(mocks.rpc.mock.calls[0][2].seenAt).toBeNull();
  });

  it('#4 the read dies on the network: kept, and sent on replay', async () => {
    mocks.readRow.mockResolvedValue({ data: null, error: netError() });
    await expect(ir.respondToOwnInvite('ev-1', 'u1', 'confirmed', at)).resolves.toEqual({ kind: 'queued' });
    mocks.readRow.mockResolvedValue({ data: { id: 'em-1', status: 'invited', responded_at: null, created_at: null }, error: null });
    mocks.rpc.mockResolvedValue({ data: { result: 'saved', previous: 'invited', member: { id: 'em-1', status: 'confirmed' } }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(res.droppedMutations).toEqual([]);
  });
});

describe('inviteSettled', () => {
  it('needs no answer once confirmed, declined or off the event', () => {
    expect(ir.inviteSettled('confirmed')).toBe(true);
    expect(ir.inviteSettled('declined')).toBe(true);
    expect(ir.inviteSettled(null)).toBe(true);
    expect(ir.inviteSettled('invited')).toBe(false);
    expect(ir.inviteSettled('maybe')).toBe(false);
    expect(ir.inviteSettled(undefined)).toBe(false);
  });
});
