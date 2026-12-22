// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * C-14 (audit 12-15): accepting a gig invite offline showed "confirmed"
 * while nothing was saved and the admin never heard. The answer is queued
 * on the phone now, sent on reconnect, and a server refusal comes back.
 */
const mocks = vi.hoisted(() => ({
  respondToEventInvite: vi.fn(),
  answerOwnInvite: vi.fn(),
  readOwnAnswerRow: vi.fn(),
  getEventWhen: vi.fn(),
  getUserEventMembership: vi.fn(),
  saveOwnAnswerNote: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}));

vi.mock('@/lib/services/events', () => ({
  respondToEventInvite: mocks.respondToEventInvite,
  answerOwnInvite: mocks.answerOwnInvite,
  readOwnAnswerRow: mocks.readOwnAnswerRow,
  getEventWhen: mocks.getEventWhen,
  getUserEventMembership: mocks.getUserEventMembership,
  saveOwnAnswerNote: mocks.saveOwnAnswerNote,
  createEvent: mocks.createEvent,
  updateEvent: mocks.updateEvent,
  deleteEvent: mocks.deleteEvent,
  createPersonalGig: vi.fn(),
  updatePersonalGig: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
}));

type Q = typeof import('../syncQueue');
type R = typeof import('../rsvpQueue');
let q: Q;
let r: R;

// As the app sends it: the time answered for (null: none) and the row as read (null: never answered).
const meta = { eventId: 'ev1', title: 'Friday at The Loft', bandId: 'b1', eventType: 'gig' as const, previousStatus: 'pending', startTime: null, seenAt: null };
const netError = () => Object.assign(new TypeError('Failed to fetch'), {});

const setOnline = (on: boolean) => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.values(mocks).forEach((m) => m.mockReset());
  // Before 265 is on the server (the cases below that don't set it): the check, then the write.
  mocks.answerOwnInvite.mockResolvedValue({ data: null, error: { code: 'PGRST202' }, missing: true });
  // The row read just before an answer sent at once (265).
  mocks.readOwnAnswerRow.mockResolvedValue({ data: { id: 'm1', responded_at: null, created_at: null }, error: null });
  setOnline(true);
  q = await import('../syncQueue');
  r = await import('../rsvpQueue');
  q.setOfflineQueueUser('u1');
});

describe('sendOrQueueRsvp', () => {
  it('offline: keeps the answer on the phone and sends nothing', async () => {
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta });
    expect(out.kind).toBe('queued');
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    const pending = await r.pendingRsvps();
    expect(pending).toEqual([expect.objectContaining({ eventId: 'ev1', membershipId: 'm1', status: 'confirmed' })]);
  });

  it('online but the request fails on the network: queued, not "failed"', async () => {
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: netError() });
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out.kind).toBe('queued');
    expect(await r.pendingRsvps()).toHaveLength(1);
  });

  it('the server refuses (no longer on the gig): refused, nothing queued', async () => {
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: null });
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out.kind).toBe('refused');
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('online and saved: sent', async () => {
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out).toEqual({ kind: 'sent', data: { id: 'm1', status: 'confirmed' }, previous: null, unchanged: false });
  });

  it('a second answer for the same invite replaces the first (latest wins)', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta });
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta });
    const pending = await r.pendingRsvps();
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe('declined');
  });
});

describe('replay on reconnect', () => {
  it('sends the queued answer and reports it for the admin notice', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m1', 'confirmed');
    expect(res.synced).toBe(1);
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ membershipId: 'm1', status: 'confirmed', title: 'Friday at The Loft' })]);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('a refusal on replay is dropped at once (reason refused), not retried for 40 minutes', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta });
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: null });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused' })]);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('still no signal on replay: stays queued', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta });
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: netError() });
    const res = await q.processSyncQueue();
    expect(res.synced).toBe(0);
    expect(res.droppedMutations).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(1);
  });
});

// Codex audit 12-17 (02 #4, 04 #3): a yes given offline for Friday must not confirm the gig
// once the admin has moved it to Saturday (258 asks everyone again for the new date).
describe('replay after the date moved', () => {
  const dated = { ...meta, date: '2026-12-18', startTime: '21:00' };
  const yes = (m = dated) => r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: m });

  it('the day moved: nothing is sent, the answer is dropped as moved', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-19', startTime: '21:00:00' }, error: null });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_DATE_MOVED' })]);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('the start time moved: nothing is sent either', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-18', startTime: '20:00:00' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('same day and time: sent as usual (the time read back with seconds)', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-18', startTime: '21:00:00' }, error: null });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m1', 'confirmed');
    expect(res.synced).toBe(1);
  });

  it('the check itself has no signal: the answer stays queued', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: null, error: netError() });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(1);
  });
});

// Codex audit 12-17 (04 #8): from the bell, offline, the sheet said the answer goes out on
// reconnect, but sending needed the membership row (a live lookup) and nothing was kept.
// The answer is kept by event; the row is found when it is sent.
describe('an inbox answer given offline (no membership row on the phone)', () => {
  const inbox = { ...meta, date: '2026-12-18', startTime: '21:00' };

  it('is kept by event and sent on reconnect to the row found then', async () => {
    const out = await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: inbox });
    expect(out.kind).toBe('queued');
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-18', startTime: '21:00:00' }, error: null });
    mocks.getUserEventMembership.mockResolvedValue({ data: { id: 'm9', status: 'pending' }, error: null });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm9', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.getUserEventMembership).toHaveBeenCalledWith('ev1', 'u1');
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m9', 'confirmed');
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ eventId: 'ev1', status: 'confirmed' })]);
  });

  it('two events answered offline both stay queued; a second answer to one replaces its first', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: inbox });
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta: { ...inbox, eventId: 'ev2' } });
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta: inbox });
    const pending = await r.pendingRsvps();
    expect(pending.map((p) => [p.eventId, p.status])).toEqual([['ev2', 'declined'], ['ev1', 'declined']]);
  });

  it('no longer on the event when it is sent: dropped as refused', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: inbox });
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-18', startTime: '21:00' }, error: null });
    mocks.getUserEventMembership.mockResolvedValue({ data: null, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused' })]);
  });
});

// Codex delta 12-17 M4: a weekly rehearsal from Dec 2, answered offline on its Dec 23 date. The
// answer carried Dec 23 and was checked against the series' first date: "moved", never sent. The
// day kept is the date answered on (rev2 #2 #3), checked to be one of its dates, the first included
// (before 265 is on the server: here; with 265: by the server).
describe('a date of a repeating rehearsal answered offline (before 265 is on the server)', () => {
  const weekly = { frequency: 'weekly', interval: 1 };
  const on = (date: string) => ({ ...meta, eventType: 'rehearsal' as const, date, startTime: '19:00' });
  const yes = (date = '2026-12-23') => r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: on(date) });
  const series = (rule: Record<string, unknown> = weekly, date = '2026-12-02') =>
    mocks.getEventWhen.mockResolvedValue({ data: { date, startTime: '19:00:00', isRecurring: true, recurrenceRule: rule }, error: null });

  it('nothing moved: sent, on a later date and on the first one', async () => {
    await yes();
    series();
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    expect((await q.processSyncQueue()).droppedMutations).toHaveLength(0);
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m1', 'confirmed');
    await yes('2026-12-02');
    expect((await q.processSyncQueue()).droppedMutations).toHaveLength(0);
    expect(mocks.respondToEventInvite).toHaveBeenCalledTimes(2);
  });

  it('that date was deleted on its own: not sent, dropped as moved', async () => {
    await yes();
    series({ ...weekly, skip_dates: ['2026-12-23'] });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('rev2 #3: its first date deleted on its own: not sent either', async () => {
    await yes('2026-12-02');
    series({ ...weekly, skip_dates: ['2026-12-02'] });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('the series moved to another day: not sent', async () => {
    await yes();
    series(weekly, '2026-12-03');
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('the repeat now ends before that date: not sent', async () => {
    await yes();
    series({ ...weekly, until: '2026-12-16' });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ error: 'BW_RSVP_DATE_MOVED' })]);
  });
});

// Codex delta 12-17 M5: Event Detail kept its answer by membership row, the inbox by event, so a
// no from Event Detail and a later yes from the inbox both went out; an answer saved online
// could also be overwritten later by an older one still waiting.
describe('one waiting answer per invite', () => {
  it('Event Detail then inbox, offline: only the latest is kept', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta });
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta });
    const pending = await r.pendingRsvps();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toEqual(expect.objectContaining({ eventId: 'ev1', status: 'confirmed', membershipId: '' }));
  });

  it('inbox then Event Detail, offline: only the latest is kept', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta });
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta });
    const pending = await r.pendingRsvps();
    expect(pending.map((p) => [p.membershipId, p.status])).toEqual([['m1', 'declined']]);
  });

  it('an answer saved online clears the older ones waiting for that invite (not other events)', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta });
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta: { ...meta, eventId: 'ev2' } });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out.kind).toBe('sent');
    expect((await r.pendingRsvps()).map((p) => p.eventId)).toEqual(['ev2']);
  });
});

// Codex delta 12-17 M6: a decline given offline hides the event at once. Dropped on replay
// (date moved), it was never sent, yet the event stayed hidden from the calendar and search.
describe('unhideUnsentDeclines', () => {
  const drop = (eventId: string, status: 'confirmed' | 'declined', type: 'rsvp' | 'update_event' = 'rsvp') => ({
    mutation: { id: `x-${eventId}`, type, timestamp: 0, retryCount: 0, payload: { membershipId: '', status, eventId } },
    error: 'BW_RSVP_DATE_MOVED',
    reason: 'refused' as const,
  });

  it('shows again every event whose decline was dropped, in a batch of several', () => {
    const out = r.unhideUnsentDeclines(['ev1', 'ev2', 'ev3'], [drop('ev1', 'declined'), drop('ev3', 'declined'), drop('ev2', 'declined', 'update_event')]);
    expect(out).toEqual(['ev2']);
  });

  it('a dropped yes changes nothing', () => {
    const hidden = ['ev1'];
    expect(r.unhideUnsentDeclines(hidden, [drop('ev1', 'confirmed')])).toBe(hidden);
  });
});

// Codex delta 12-17 H12 / M5 (265), Codex rev2 of #703: the server checks what the member saw and
// writes the answer in one step, on the row answered, over nothing newer than what the phone read.
describe('with 265 on the server', () => {
  const seen = { ...meta, date: '2099-06-12', startTime: '21:00', seenAt: '2099-06-01T10:00:00.123456+00:00' };
  const rpc = (result: string, extra: Record<string, unknown> = {}) =>
    mocks.answerOwnInvite.mockResolvedValue({ data: { result, member: { id: 'm1', status: 'confirmed' }, previous: 'pending', ...extra }, error: null });

  it('replay sends what the member saw, the row, the row as read, and this phone\'s earlier requests', async () => {
    await q.rememberOwnAnswerRequest('ev1', 'r-earlier');
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    const [queued] = await r.pendingRsvps();
    rpc('saved');
    const res = await q.processSyncQueue();
    expect(mocks.answerOwnInvite).toHaveBeenCalledWith('ev1', 'confirmed', {
      day: '2099-06-12', start: '21:00', requestId: queued.requestId, memberId: 'm1', invitedAt: undefined,
      seenAt: '2099-06-01T10:00:00.123456+00:00', own: ['r-earlier'], user: 'u1', series: undefined,
    });
    expect(queued.requestId).toBeTruthy();
    expect(mocks.getEventWhen).not.toHaveBeenCalled();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ eventId: 'ev1', status: 'confirmed' })]);
  });

  it('rev2 #9: the admins are told the answer it replaced on the server, not the phone\'s guess', async () => {
    // Pending; a yes offline, then a no from the inbox: the phone thinks the no follows a yes.
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta: { ...seen, previousStatus: 'confirmed' } });
    rpc('saved', { previous: 'pending' });
    const res = await q.processSyncQueue();
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ status: 'declined', previousStatus: 'pending' })]);
  });

  it('replay: moved since, nothing written, dropped as moved', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    rpc('moved');
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('rev2 #5 #7: answered elsewhere since, or invited again: dropped and said (its decline shows the event again)', async () => {
    for (const result of ['stale', 'replaced']) {
      await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
      rpc(result);
      const res = await q.processSyncQueue();
      expect(res.rsvpsSent).toHaveLength(0);
      expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_SUPERSEDED' })]);
      expect(r.unhideUnsentDeclines(['ev1'], res.droppedMutations)).toEqual([]);
      expect(await r.pendingRsvps()).toHaveLength(0);
    }
  });

  it('replay: already the answer, nobody is told', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    rpc('unchanged');
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toHaveLength(0);
    expect(res.rsvpsSent).toHaveLength(0);
  });

  it('replay: no signal for the call, stays queued, and goes again with the same request', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    mocks.answerOwnInvite.mockResolvedValue({ data: null, error: netError() });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(1);
    const first = mocks.answerOwnInvite.mock.calls[0][2].requestId;
    // The request may have been written: it is this phone's own from now on.
    expect(await q.ownAnswerRequests('ev1')).toContain(first);
    rpc('saved', { retry: true });
    await q.processSyncQueue(undefined, { force: true });
    expect(mocks.answerOwnInvite.mock.calls[1][2].requestId).toBe(first);
  });

  it('online: the moved event comes back refused as moved, nothing queued', async () => {
    rpc('moved');
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    expect(out.kind).toBe('refused');
    expect((out as any).error.code).toBe('BW_RSVP_DATE_MOVED');
    expect(mocks.answerOwnInvite).toHaveBeenCalledWith('ev1', 'confirmed', expect.objectContaining({ day: '2099-06-12', start: '21:00', memberId: 'm1' }));
    // rev3 #5: the row is read just before it; rev5 #3: written over the row as the member saw it.
    expect(mocks.readOwnAnswerRow).toHaveBeenCalledWith('ev1', { memberId: 'm1' });
    expect(mocks.answerOwnInvite.mock.calls[0][2].seenAt).toBe(seen.seenAt);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('online: invited again since: refused as superseded', async () => {
    rpc('replaced');
    const out = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    expect((out as any).error.code).toBe('BW_RSVP_SUPERSEDED');
  });

  it('online: saved returns the row and what it replaced; no signal keeps it on the phone with its request', async () => {
    rpc('saved');
    expect(await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen }))
      .toEqual({ kind: 'sent', data: { id: 'm1', status: 'confirmed' }, previous: 'pending', unchanged: false, requestId: expect.any(String) });
    mocks.answerOwnInvite.mockResolvedValue({ data: null, error: netError() });
    expect((await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: true, meta: seen })).kind).toBe('queued');
    const [kept] = await r.pendingRsvps();
    // rev2 #10: the reply was lost, not the answer: sent again, the same request.
    expect(kept.requestId).toBe(mocks.answerOwnInvite.mock.calls[1][2].requestId);
  });

  // rev2 #8: an online Going still on its way; a no kept offline meanwhile is newer.
  it('rev2 #8: a slow online answer clears only the answers that were waiting before it', async () => {
    let release!: () => void;
    mocks.answerOwnInvite.mockImplementation(() => new Promise((res) => {
      release = () => res({ data: { result: 'saved', member: { id: 'm1', status: 'confirmed' }, previous: 'pending' }, error: null });
    }));
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta: seen }); // older, waiting
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.answerOwnInvite).toHaveBeenCalled());
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen }); // newer, while on its way
    const newer = (await r.pendingRsvps())[0];
    release();
    // Written, but the no given after it is what the admins hear (rev5 #8).
    expect((await going).kind).toBe('overtaken');
    const left = await r.pendingRsvps();
    expect(left).toHaveLength(1);
    expect(left[0].requestId).toBe(newer.requestId);
    // …and it knows the Going was this phone's: written over it, not refused as someone else's.
    expect(left[0].own).toContain(mocks.answerOwnInvite.mock.calls[0][2].requestId);
  });

  it('rev2 #8: its reply lost while a newer answer was kept: the newer one stands', async () => {
    let fail!: () => void;
    mocks.answerOwnInvite.mockImplementation(() => new Promise((res) => { fail = () => res({ data: null, error: netError() }); }));
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.answerOwnInvite).toHaveBeenCalled());
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    fail();
    expect((await going).kind).toBe('overtaken');
    expect((await r.pendingRsvps()).map((p) => p.status)).toEqual(['declined']);
  });

  // rev3 #4: Event Detail Going on its way; a no from the inbox saved meanwhile (nothing waiting);
  // then the Going's request dies on the network. It is not kept: the no stands.
  it('rev3 #4: a failed answer is not kept when this phone answered again after it, sent or kept', async () => {
    let fail!: () => void;
    mocks.answerOwnInvite.mockImplementation(() => new Promise((res) => { fail = () => res({ data: null, error: netError() }); }));
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.answerOwnInvite).toHaveBeenCalled());
    await q.rememberOwnAnswerRequest('ev1', 'r-inbox-no'); // the inbox's no, sent and saved
    fail();
    expect((await going).kind).toBe('overtaken');
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  // rev3 #5: what an answer lists as this phone's is what began before it, never after.
  it('rev3 #5: an answer lists only the requests begun before it', async () => {
    rpc('saved');
    await q.rememberOwnAnswerRequest('ev1', 'r-before');
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    const first = mocks.answerOwnInvite.mock.calls[0][2];
    expect(first.own).toEqual(['r-before']);
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    const [kept] = await r.pendingRsvps();
    expect(kept.own).toEqual(['r-before', first.requestId]);
  });

  it('rev3 #4: on replay, stale because of a newer answer from this phone: dropped quietly', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    await q.rememberOwnAnswerRequest('ev1', 'r-newer');
    rpc('stale');
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toHaveLength(0);
    expect(res.rsvpsSent).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  // rev3 #6: kept by a build from before 12-17: no request id, nothing read kept.
  it('rev3 #6: an answer kept by an older build is not sent: dropped, the member answers again', async () => {
    await q.enqueueMutation('rsvp', { membershipId: '', status: 'confirmed', eventId: 'ev1', title: 'Friday at The Loft', date: '2099-06-12' });
    rpc('saved');
    const res = await q.processSyncQueue();
    expect(mocks.answerOwnInvite).not.toHaveBeenCalled();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_SUPERSEDED' })]);
  });

  // rev3 #9: sent, but the cleaned queue could not be stored: it goes again (its first reply), and
  // the admins are told then, once; not now as well.
  it('rev3 #9: the admins are told only once the sent answer has left the stored queue', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    rpc('saved');
    const setItem = window.localStorage.setItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k.startsWith('bw:offline_queue:')) throw new Error('QuotaExceededError');
      return setItem(k, v);
    });
    const first = await q.processSyncQueue();
    spy.mockRestore();
    expect(first.rsvpsSent).toHaveLength(0);
    rpc('saved', { retry: true });
    const second = await q.processSyncQueue(undefined, { force: true });
    expect(second.rsvpsSent).toHaveLength(1);
  });

  // rev3 #10: another account signed in on this phone while the answer was on its way.
  it('rev3 #10: answered for its own account only; another one signed in: stays in its queue', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    mocks.answerOwnInvite.mockResolvedValue({ data: { result: 'other_user' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.answerOwnInvite.mock.calls[0][2].user).toBe('u1');
    expect(res.droppedMutations).toHaveLength(0);
    expect(res.rsvpsSent).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(1);
  });

  // rev4 #1: an online Going whose row read is slow; a no given offline meanwhile is newer.
  it('rev4 #1: an answer is this phone\'s from when it is begun: one given while its row is read is newer, and it goes nowhere', async () => {
    let readBack!: () => void;
    mocks.readOwnAnswerRow.mockImplementationOnce(() => new Promise((res) => {
      readBack = () => res({ data: { id: 'm1', responded_at: null, created_at: null }, error: null });
    }));
    rpc('saved');
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.readOwnAnswerRow).toHaveBeenCalled());
    const [goingId] = await q.ownAnswerRequests('ev1', 'u1');
    expect(goingId).toBeTruthy();
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    const [no] = await r.pendingRsvps();
    // The no counts the Going as earlier: written over it if the Going lands first.
    expect(no.own).toContain(goingId);
    readBack();
    expect((await going).kind).toBe('overtaken');
    expect(mocks.answerOwnInvite).not.toHaveBeenCalled();
    expect((await r.pendingRsvps()).map((p) => p.status)).toEqual(['declined']);
  });

  // rev4 #1: the Going was sent, then a no given online while it was on its way: the no lists it.
  it('rev4 #1: an answer sent while an earlier one is on its way lists it as this phone\'s', async () => {
    let release!: () => void;
    mocks.answerOwnInvite.mockImplementationOnce(() => new Promise((res) => {
      release = () => res({ data: { result: 'saved', member: { id: 'm1', status: 'confirmed' }, previous: 'pending' }, error: null });
    }));
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.answerOwnInvite).toHaveBeenCalledTimes(1));
    rpc('saved');
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: true, meta: seen });
    expect(mocks.answerOwnInvite.mock.calls[1][2].own).toContain(mocks.answerOwnInvite.mock.calls[0][2].requestId);
    release();
    await going;
  });

  // rev4 #2: another account signed in while the answer was being kept or sent.
  it('rev4 #2: kept or sent for the account that gave it only: another one signed in, nothing kept or sent', async () => {
    q.setOfflineQueueUser('u2');
    const kept = await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta: seen });
    expect(kept).toEqual({ kind: 'refused', error: expect.objectContaining({ code: 'BW_RSVP_OTHER_ACCOUNT' }) });
    expect(await r.pendingRsvps()).toHaveLength(0);
    const sent = await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: true, meta: seen });
    expect(sent.kind).toBe('refused');
    expect(mocks.answerOwnInvite).not.toHaveBeenCalled();
    expect(await r.pendingRsvps()).toHaveLength(0);
    q.setOfflineQueueUser('u1');
    expect(await r.pendingRsvps()).toHaveLength(0);
    expect(await q.ownAnswerRequests('ev1', 'u1')).toEqual([]);
    expect(await q.ownAnswerRequests('ev1', 'u2')).toEqual([]);
  });

  // rev4 #4: a no kept offline; a Going sent online after it is refused (wrote nothing); then
  // someone else's answer. The no is not taken as overtaken by the Going: dropped and said, and
  // the server's row comes back for the screen.
  it('rev4 #4: a newer answer that wrote nothing does not hide a superseded one', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    mocks.answerOwnInvite.mockResolvedValueOnce({ data: { result: 'moved', member: { id: 'm1', status: 'pending' } }, error: null });
    expect((await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen })).kind).toBe('refused');
    rpc('stale', { member: { id: 'm1', status: 'confirmed' }, previous: 'confirmed' });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_SUPERSEDED' })]);
    expect(res.rsvpRows).toEqual([{ eventId: 'ev1', status: 'confirmed' }]);
  });

  // rev4 #5: no offline, then Going offline (it replaces the no); the Going is dropped and the row
  // can't be read: what shows again is the answer from before both, not the no shown in between.
  it('rev4 #5: a kept answer replaced by a newer one keeps the answer from before both', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: { ...seen, previousStatus: 'pending' } });
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: { ...seen, previousStatus: 'declined' } });
    const [kept] = await r.pendingRsvps();
    expect(kept).toMatchObject({ status: 'confirmed', previousStatus: 'pending' });
    mocks.answerOwnInvite.mockResolvedValue({ data: { result: 'moved' }, error: null });
    const res = await q.processSyncQueue();
    const out = r.rollBackUnsentAnswers({ ev1: [{ userId: 'u1', status: 'confirmed' }] }, res.droppedMutations, 'u1');
    expect(out.ev1[0].status).toBe('pending');
  });

  // rev4 #7: one answer replayed twice (a pass after another, two tabs): the notice carries its
  // request, so the admins get it once (265's index).
  it('rev4 #7: an answer sent on replay is told with its request', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    const [kept] = await r.pendingRsvps();
    rpc('saved');
    const res = await q.processSyncQueue();
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ requestId: kept.requestId })]);
  });

  // rev5 #1: the queue could not be read while an online answer kept its copy: read as empty, the
  // unsent changes before it were written away.
  it('rev5 #1: a queue that can\'t be read is not written over by an online answer', async () => {
    await q.enqueueMutation('update_event', { eventId: 'ev9', updates: { title: 'Late set' } });
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm2', status: 'declined', online: false, meta: { ...seen, eventId: 'ev2' } });
    const key = q.getOfflineQueueKey('u1');
    const realGet = localStorage.getItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === key) throw new Error('read failed');
      return realGet(k);
    });
    rpc('saved');
    try {
      await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
      expect(spy).toHaveBeenCalledWith(key);
    } finally {
      spy.mockRestore();
    }
    const left = await q.getPendingMutations();
    expect(left.map((m) => m.type).sort()).toEqual(['rsvp', 'update_event']);
  });

  // rev5 #2: a no begun offline, then a Going begun online before the no was kept: the Going is the
  // later answer, sent; the no is not taken as newer.
  it('rev5 #2: answers begun together keep the order they were given in', async () => {
    rpc('saved');
    const no = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    expect((await no).kind).toBe('queued');
    expect((await going).kind).toBe('sent');
    // Replayed after it, the no is older: nothing more is said or written over the Going.
    rpc('stale', { member: { id: 'm1', status: 'confirmed' } });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toEqual([]);
    expect(res.rsvpsSent).toEqual([]);
  });

  // rev5 #3: the row read just before sending came back after another device's answer: the answer
  // is checked against the row as the member saw it, not that one.
  it('rev5 #3: an answer sent at once is written only over the row as the member saw it', async () => {
    mocks.readOwnAnswerRow.mockResolvedValueOnce({ data: { id: 'm1', responded_at: '2099-06-02T09:00:00+00:00', created_at: null, status: 'declined' }, error: null });
    rpc('stale', { member: { id: 'm1', status: 'declined' } });
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    expect(mocks.answerOwnInvite.mock.calls[0][2].seenAt).toBe(seen.seenAt);
  });

  // rev5 #7: a Going kept offline, then a no sent online whose copy was kept, the app closed before
  // its reply: only the no goes on replay (the Going would tell the admins Going, then dropped out).
  it('rev5 #7: on replay only the latest answer to an invite is sent', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: { ...seen, previousStatus: 'pending' } });
    const [going] = await r.pendingRsvps();
    // The no's copy, kept before it went (as sendNow keeps it), the Going among the ones before it.
    await q.rememberOwnAnswerRequest('ev1', 'r-no', 'u1');
    await q.enqueueMutation('rsvp', { ...seen, membershipId: 'm1', status: 'declined', requestId: 'r-no', own: [going.requestId] }, undefined, { owner: 'u1', keepOthers: true });
    rpc('saved', { member: { id: 'm1', status: 'declined' }, previous: 'pending' });
    const res = await q.processSyncQueue();
    expect(mocks.answerOwnInvite).toHaveBeenCalledTimes(1);
    expect(mocks.answerOwnInvite.mock.calls[0][1]).toBe('declined');
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ status: 'declined', previousStatus: 'pending' })]);
    expect(await q.getPendingMutations()).toEqual([]);
  });

  // rev5 #8: a Going whose reply is slow, then a no saved first: the Going's late "saved" is not
  // told (the admins would hear Going last); the same answer twice is still told once.
  it('rev5 #8: a late reply for an answer given again since is not told', async () => {
    let release!: () => void;
    mocks.answerOwnInvite.mockImplementationOnce(() => new Promise((res) => {
      release = () => res({ data: { result: 'saved', member: { id: 'm1', status: 'confirmed' }, previous: 'pending' }, error: null });
    }));
    const going = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.answerOwnInvite).toHaveBeenCalledTimes(1));
    rpc('saved', { member: { id: 'm1', status: 'declined' }, previous: 'confirmed' });
    expect((await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: true, meta: seen })).kind).toBe('sent');
    release();
    expect((await going).kind).toBe('overtaken');
  });

  it('rev5 #8: the same answer given twice: the first is told, the second is unchanged', async () => {
    let release!: () => void;
    mocks.answerOwnInvite.mockImplementationOnce(() => new Promise((res) => {
      release = () => res({ data: { result: 'saved', member: { id: 'm1', status: 'confirmed' }, previous: 'pending' }, error: null });
    }));
    const first = r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    await vi.waitFor(() => expect(mocks.answerOwnInvite).toHaveBeenCalledTimes(1));
    rpc('unchanged', { previous: 'confirmed' });
    expect((await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: true, meta: seen })).kind).toBe('sent');
    release();
    expect(await first).toMatchObject({ kind: 'sent', unchanged: false });
  });

  // rev6 #5: this phone's earlier Going is known; reading that history fails once for the no.
  it('rev6 #5: a history read that fails once is tried again, never taken as empty', async () => {
    await q.rememberOwnAnswerRequest('ev1', 'r-old', 'u1');
    const real = localStorage.getItem.bind(localStorage);
    let fails = 1; // the first read of it (its marked copy) fails
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === 'bw:rsvp_own:u1' && fails > 0) { fails--; throw new Error('read failed'); }
      return real(k);
    });
    rpc('saved', { member: { id: 'm1', status: 'declined' }, previous: 'confirmed' });
    try {
      expect((await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: true, meta: seen })).kind).toBe('sent');
    } finally {
      spy.mockRestore();
    }
    expect(mocks.answerOwnInvite.mock.calls[0][2].own).toEqual(['r-old']);
  });

  // rev6 #2: the queue's read-modify-write is held across tabs (Web Locks) where there are any.
  it('rev6 #2: queue changes take the shared lock', async () => {
    const request = vi.fn((_name: string, fn: () => Promise<unknown>) => fn());
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
      await q.enqueueMutation('update_event', { eventId: 'ev9', updates: {} });
      expect(request).toHaveBeenCalledWith('bw:offline_queue', expect.any(Function));
    } finally {
      delete (navigator as any).locks;
    }
  });

  // rev6 #10: the queue can't be read again before an answer is replayed: it waits (a later answer
  // may have replaced it), nothing is sent.
  it('rev6 #10: an answer whose queue can\'t be read again before replay waits', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    const key = q.getOfflineQueueKey('u1');
    const real = localStorage.getItem.bind(localStorage);
    let reads = 0;
    // The pass reads the queue (its marked copy, then the value); every read after that fails.
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === key && ++reads > 2) throw new Error('read failed');
      return real(k);
    });
    rpc('saved');
    try {
      await q.processSyncQueue();
    } finally {
      spy.mockRestore();
    }
    expect(mocks.answerOwnInvite).not.toHaveBeenCalled();
  });

  // rev5 #5: another account signed in while the pass ran: its result says whose it is.
  it('rev5 #5: a pass says the account it sent for', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    rpc('saved');
    expect((await q.processSyncQueue()).owner).toBe('u1');
  });

  // rev5 #6: a lineup read begun before a replay that refused a waiting no is read again, not shown
  // with the no that waits no more.
  it('rev5 #6: the waiting answers of a read begun before an answer left the queue are not used', async () => {
    await r.sendOrQueueRsvp({ owner: 'u1', membershipId: 'm1', status: 'declined', online: false, meta: seen });
    const since = q.answersLeftCount();
    expect(await r.waitingSince(since)).toHaveLength(1);
    rpc('stale', { member: { id: 'm1', status: 'confirmed' } });
    await q.processSyncQueue();
    expect(await r.waitingSince(since)).toBeNull();
    expect(await r.waitingSince(q.answersLeftCount())).toEqual([]);
  });
});

// rev3 #7: a no given offline is shown at once; dropped on replay, the answer before it shows again,
// even when the lineup can't be read again right away.
describe('rollBackUnsentAnswers', () => {
  const drop = (eventId: string, status: 'confirmed' | 'declined', previousStatus?: string) => ({
    mutation: { id: `x-${eventId}`, type: 'rsvp' as const, timestamp: 0, retryCount: 0, payload: { membershipId: '', status, eventId, previousStatus } },
    error: 'BW_RSVP_SUPERSEDED',
    reason: 'refused' as const,
  });
  it('puts back the user\'s answer before each dropped one, nobody else\'s', () => {
    const map = { ev1: [{ userId: 'u1', status: 'declined' }, { userId: 'u2', status: 'declined' }], ev2: [{ userId: 'u1', status: 'confirmed' }] };
    const out = r.rollBackUnsentAnswers(map, [drop('ev1', 'declined', 'confirmed'), drop('ev2', 'confirmed')], 'u1');
    expect(out.ev1).toEqual([{ userId: 'u1', status: 'confirmed' }, { userId: 'u2', status: 'declined' }]);
    expect(out.ev2).toEqual([{ userId: 'u1', status: 'pending' }]);
    expect(r.rollBackUnsentAnswers(map, [], 'u1')).toBe(map);
  });
});

describe('withWaitingAnswers', () => {
  it('shows the waiting answer on the user\'s own row only', () => {
    const map = { ev1: [{ userId: 'u1', status: 'pending' }, { userId: 'u2', status: 'pending' }] };
    const out = r.withWaitingAnswers(map, [{ membershipId: 'm1', status: 'confirmed', eventId: 'ev1' }], 'u1');
    expect(out.ev1).toEqual([{ userId: 'u1', status: 'confirmed' }, { userId: 'u2', status: 'pending' }]);
  });
});

// rev4 #4 #5: after a pass, the user's own answers as the server has them.
describe('withServerAnswers / unhideServerAnswered', () => {
  it('the server\'s answer shows once nothing waits for it; the event a dropped no hid shows again', () => {
    const map = { ev1: [{ userId: 'u1', status: 'declined' }, { userId: 'u2', status: 'declined' }], ev2: [{ userId: 'u1', status: 'declined' }] };
    const rows = [{ eventId: 'ev1', status: 'confirmed' }, { eventId: 'ev2', status: 'pending' }];
    expect(r.withServerAnswers(map, rows, 'u1', ['ev2'])).toEqual({
      ev1: [{ userId: 'u1', status: 'confirmed' }, { userId: 'u2', status: 'declined' }],
      ev2: [{ userId: 'u1', status: 'declined' }],
    });
    expect(r.unhideServerAnswered(['ev1', 'ev2', 'ev3'], rows, ['ev2'])).toEqual(['ev2', 'ev3']);
    expect(r.unhideServerAnswered(['ev1'], [{ eventId: 'ev1', status: 'declined' }])).toEqual(['ev1']);
    expect(r.withServerAnswers(map, [], 'u1')).toBe(map);
  });
});


// Final audit #13: a pending rehearsal opened with no signal: the membership read fails, and the
// screen showed "accepted" with no answers. The row on this phone's lineup is used, with the
// answer still waiting for it.
describe('openedMembership', () => {
  const offline = { data: null, error: netError() };
  const lineup = [{ userId: 'u2', memberId: 'm2', status: 'confirmed' }, { userId: 'u1', memberId: 'm1', status: 'pending', respondedAt: null, fee: 120 }];

  it('no signal: the row from this phone\'s lineup, so it can be answered', () => {
    const { membership, waiting } = r.openedMembership('ev1', 'u1', offline, lineup, []);
    expect(membership).toMatchObject({ id: 'm1', event_id: 'ev1', user_id: 'u1', status: 'pending', fee: 120 });
    expect(membership?.responded_at).toBeUndefined();
    expect(waiting).toBeUndefined();
  });

  it('no signal: an answer still waiting (from the inbox, by event) is the one shown', () => {
    const queued = [{ membershipId: '', eventId: 'ev1', status: 'declined' }] as unknown as import('../syncQueue').QueuedRsvp[];
    const { membership, waiting } = r.openedMembership('ev1', 'u1', offline, lineup, queued);
    expect(membership?.status).toBe('declined');
    expect(waiting?.status).toBe('declined');
  });

  it('read: the server\'s row; not on the event: none, the lineup on the phone is not used', () => {
    const server = { id: 'm1', event_id: 'ev1', user_id: 'u1', status: 'confirmed' as const, created_at: '' };
    expect(r.openedMembership('ev1', 'u1', { data: server, error: null }, lineup, []).membership).toBe(server);
    expect(r.openedMembership('ev1', 'u1', { data: null, error: null }, lineup, []).membership).toBeNull();
    expect(r.openedMembership('ev1', 'u1', offline, [], []).membership).toBeNull();
  });

  it('no signal, back on the page: the row it showed, unless the lineup on the phone changed since', () => {
    const shown = { id: 'm1', event_id: 'ev1', user_id: 'u1', status: 'confirmed' as const, created_at: '', responded_at: '2026-11-16T10:00:00Z' };
    type Line = { userId: string; memberId?: string; status?: string; respondedAt?: string | null };
    const mine = (status: string, respondedAt: string | null = null): Line[] => [{ userId: 'u1', memberId: 'm1', status, respondedAt }, { userId: 'u2', memberId: 'm2', status: 'confirmed' }];
    const open = (cached: Line[] | undefined, news: boolean) => r.openedMembership('ev1', 'u1', offline, cached, [], shown, news).membership;
    // An older lineup (the answer was given elsewhere, or just now): the page's row.
    expect(open(undefined, false)).toBe(shown);
    expect(open(mine('pending'), false)).toBe(shown);
    expect(open(mine('confirmed'), true)).toBe(shown);
    // Asked again on a new date (no answer, no time of it), taken off: never the old Going.
    expect(open(mine('pending'), true)?.status).toBe('pending');
    expect(open(mine('declined', '2026-11-16T11:00:00Z'), true)?.status).toBe('declined');
    expect(open([{ userId: 'u2', status: 'confirmed' }], true)).toBeNull();
    // Read: what was shown never stands in for it.
    expect(r.openedMembership('ev1', 'u1', { data: null, error: null }, lineup, [], shown).membership).toBeNull();
  });

  it('knows when the lineup has another answer of the user\'s than before', () => {
    const l = (status: string) => [{ userId: 'u1', status }, { userId: 'u2', status: 'pending' }];
    expect(r.lineupAnswerChanged(l('confirmed'), l('pending'), 'u1')).toBe(true);
    expect(r.lineupAnswerChanged(l('confirmed'), [{ userId: 'u2', status: 'pending' }], 'u1')).toBe(true);
    expect(r.lineupAnswerChanged(l('confirmed'), undefined, 'u1')).toBe(true);
    expect(r.lineupAnswerChanged(l('confirmed'), l('confirmed'), 'u1')).toBe(false);
    // The first lineup this phone gets says nothing new.
    expect(r.lineupAnswerChanged(undefined, l('pending'), 'u1')).toBe(false);
  });
});

/**
 * Case 116 (Dec 20 feedback): an answer given offline with a note kept the answer and lost the
 * note. The note waits with the answer and is written with it once it is saved.
 */
describe('116: a note given offline goes with its answer', () => {
  const inbox = { ...meta, date: '2099-06-12', startTime: '21:00', seenAt: null };
  const rpc = (result: string) =>
    mocks.answerOwnInvite.mockResolvedValue({ data: { result, member: { id: 'm1', status: 'confirmed' }, previous: 'pending' }, error: null });

  it('kept with the answer, written once the answer is saved', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: { ...inbox, note: 'I can bring the PA' } });
    expect(await r.pendingRsvps()).toEqual([expect.objectContaining({ eventId: 'ev1', note: 'I can bring the PA' })]);
    rpc('saved');
    mocks.saveOwnAnswerNote.mockResolvedValue({ error: null });
    const res = await q.processSyncQueue();
    expect(mocks.saveOwnAnswerNote).toHaveBeenCalledWith('ev1', 'u1', 'I can bring the PA');
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ eventId: 'ev1', status: 'confirmed' })]);
    expect(await r.pendingRsvps()).toEqual([]);
  });

  it('no signal for the note: the answer stays queued and both go again', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: { ...inbox, note: 'Late by 10 min' } });
    rpc('saved');
    mocks.saveOwnAnswerNote.mockResolvedValue({ error: netError() });
    await q.processSyncQueue();
    expect(await r.pendingRsvps()).toEqual([expect.objectContaining({ note: 'Late by 10 min' })]);
    rpc('unchanged');
    mocks.saveOwnAnswerNote.mockResolvedValue({ error: null });
    await q.processSyncQueue(undefined, { force: true });
    expect(mocks.saveOwnAnswerNote).toHaveBeenLastCalledWith('ev1', 'u1', 'Late by 10 min');
    expect(await r.pendingRsvps()).toEqual([]);
  });

  // Re-review of #734, medium 4: the answer unchanged, only the note new: the admins hear it too.
  it('already the answer: reported for the notice because of the note', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: { ...inbox, note: 'I can only get there at 7' } });
    rpc('unchanged');
    mocks.saveOwnAnswerNote.mockResolvedValue({ error: null });
    const res = await q.processSyncQueue();
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ eventId: 'ev1', status: 'confirmed', previousStatus: 'confirmed', note: 'I can only get there at 7' })]);
  });

  it('no note: nothing else is written', async () => {
    await r.queueOwnInviteAnswer({ owner: 'u1', status: 'confirmed', meta: inbox });
    rpc('saved');
    await q.processSyncQueue();
    expect(mocks.saveOwnAnswerNote).not.toHaveBeenCalled();
  });
});

// Review of #734, M5 (case 298): the app reopened asked again for an answer still waiting.
describe('298: after the app is reopened, a waiting answer is known', () => {
  it('answered offline, then a fresh start reads the queue: it waits for that event only', async () => {
    setOnline(false);
    expect(await r.queueOwnInviteAnswer({ owner: 'u1', status: 'declined', meta })).toMatchObject({ kind: 'queued' });
    vi.resetModules();
    q = await import('../syncQueue');
    r = await import('../rsvpQueue');
    q.setOfflineQueueUser('u1'); // signed in again
    expect(await r.answerWaits('ev1')).toBe(true);
    expect(await r.answerWaits('ev2')).toBe(false);
  });
});
