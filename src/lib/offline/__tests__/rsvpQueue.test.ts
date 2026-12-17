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
  getEventWhen: vi.fn(),
  getUserEventMembership: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}));

vi.mock('@/lib/services/events', () => ({
  respondToEventInvite: mocks.respondToEventInvite,
  answerOwnInvite: mocks.answerOwnInvite,
  getEventWhen: mocks.getEventWhen,
  getUserEventMembership: mocks.getUserEventMembership,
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

const meta = { eventId: 'ev1', title: 'Friday at The Loft', bandId: 'b1', eventType: 'gig' as const, previousStatus: 'pending' };
const netError = () => Object.assign(new TypeError('Failed to fetch'), {});

const setOnline = (on: boolean) => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.values(mocks).forEach((m) => m.mockReset());
  // Before 265 is on the server (the cases below that don't set it): the check, then the write.
  mocks.answerOwnInvite.mockResolvedValue({ data: null, error: { code: 'PGRST202' }, missing: true });
  setOnline(true);
  q = await import('../syncQueue');
  r = await import('../rsvpQueue');
  q.setOfflineQueueUser('u1');
});

describe('sendOrQueueRsvp', () => {
  it('offline: keeps the answer on the phone and sends nothing', async () => {
    const out = await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta });
    expect(out.kind).toBe('queued');
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    const pending = await r.pendingRsvps();
    expect(pending).toEqual([expect.objectContaining({ eventId: 'ev1', membershipId: 'm1', status: 'confirmed' })]);
  });

  it('online but the request fails on the network: queued, not "failed"', async () => {
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: netError() });
    const out = await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out.kind).toBe('queued');
    expect(await r.pendingRsvps()).toHaveLength(1);
  });

  it('the server refuses (no longer on the gig): refused, nothing queued', async () => {
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: null });
    const out = await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out.kind).toBe('refused');
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('online and saved: sent', async () => {
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const out = await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: true, meta });
    expect(out).toEqual({ kind: 'sent', data: { id: 'm1', status: 'confirmed' } });
  });

  it('a second answer for the same invite replaces the first (latest wins)', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta });
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'declined', online: false, meta });
    const pending = await r.pendingRsvps();
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe('declined');
  });
});

describe('replay on reconnect', () => {
  it('sends the queued answer and reports it for the admin notice', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m1', 'confirmed');
    expect(res.synced).toBe(1);
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ membershipId: 'm1', status: 'confirmed', title: 'Friday at The Loft' })]);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('a refusal on replay is dropped at once (reason refused), not retried for 40 minutes', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta });
    mocks.respondToEventInvite.mockResolvedValue({ data: null, error: null });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused' })]);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('still no signal on replay: stays queued', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta });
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
  const yes = (m = dated) => r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: m });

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
    const out = await r.queueOwnInviteAnswer({ status: 'confirmed', meta: inbox });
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
    await r.queueOwnInviteAnswer({ status: 'confirmed', meta: inbox });
    await r.queueOwnInviteAnswer({ status: 'declined', meta: { ...inbox, eventId: 'ev2' } });
    await r.queueOwnInviteAnswer({ status: 'declined', meta: inbox });
    const pending = await r.pendingRsvps();
    expect(pending.map((p) => [p.eventId, p.status])).toEqual([['ev2', 'declined'], ['ev1', 'declined']]);
  });

  it('no longer on the event when it is sent: dropped as refused', async () => {
    await r.queueOwnInviteAnswer({ status: 'confirmed', meta: inbox });
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-18', startTime: '21:00' }, error: null });
    mocks.getUserEventMembership.mockResolvedValue({ data: null, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused' })]);
  });
});

// Codex delta 12-17 M4: a weekly rehearsal from Dec 2, answered offline on its Dec 23 date. The
// answer carried Dec 23 and was checked against the series' first date: "moved", never sent.
describe('a later date of a repeating rehearsal answered offline', () => {
  const weekly = { frequency: 'weekly', interval: 1 };
  const onDec23 = { ...meta, eventType: 'rehearsal' as const, date: '2026-12-02', occurrence: '2026-12-23', startTime: '19:00' };
  const yes = () => r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: onDec23 });

  it('Event Detail keeps the series start as the day checked, and the date answered on', async () => {
    const { answerDay } = await import('@/lib/inviteWhen');
    const day = answerDay({ date: '2026-12-23', seriesDate: '2026-12-02' });
    expect(day).toEqual({ date: '2026-12-02', occurrence: '2026-12-23' });
    expect(answerDay({ date: '2026-12-02' })).toEqual({ date: '2026-12-02' });
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: { ...meta, ...day, startTime: '19:00' } });
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-02', startTime: '19:00:00', isRecurring: true, recurrenceRule: weekly }, error: null });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toHaveLength(0);
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m1', 'confirmed');
  });

  it('nothing moved: sent', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-02', startTime: '19:00:00', isRecurring: true, recurrenceRule: weekly }, error: null });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).toHaveBeenCalledWith('m1', 'confirmed');
    expect(res.droppedMutations).toHaveLength(0);
  });

  it('that date was deleted on its own: not sent, dropped as moved', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-02', startTime: '19:00:00', isRecurring: true, recurrenceRule: { ...weekly, skip_dates: ['2026-12-23'] } }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('the series moved to another day: not sent', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-03', startTime: '19:00:00', isRecurring: true, recurrenceRule: weekly }, error: null });
    const res = await q.processSyncQueue();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('the repeat now ends before that date: not sent', async () => {
    await yes();
    mocks.getEventWhen.mockResolvedValue({ data: { date: '2026-12-02', startTime: '19:00:00', isRecurring: true, recurrenceRule: { ...weekly, until: '2026-12-16' } }, error: null });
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
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'declined', online: false, meta });
    await r.queueOwnInviteAnswer({ status: 'confirmed', meta });
    const pending = await r.pendingRsvps();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toEqual(expect.objectContaining({ eventId: 'ev1', status: 'confirmed', membershipId: '' }));
  });

  it('inbox then Event Detail, offline: only the latest is kept', async () => {
    await r.queueOwnInviteAnswer({ status: 'confirmed', meta });
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'declined', online: false, meta });
    const pending = await r.pendingRsvps();
    expect(pending.map((p) => [p.membershipId, p.status])).toEqual([['m1', 'declined']]);
  });

  it('an answer saved online clears the older ones waiting for that invite (not other events)', async () => {
    await r.queueOwnInviteAnswer({ status: 'declined', meta });
    await r.queueOwnInviteAnswer({ status: 'declined', meta: { ...meta, eventId: 'ev2' } });
    mocks.respondToEventInvite.mockResolvedValue({ data: { id: 'm1', status: 'confirmed' }, error: null });
    const out = await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: true, meta });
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

// Codex delta 12-17 H12 / M5 (265): the server checks what the member saw and writes the answer in
// one step, and an answer kept on the phone never overwrites one given after it.
describe('with 265 on the server', () => {
  const seen = { ...meta, date: '2099-06-12', startTime: '21:00', occurrence: undefined };
  const rpc = (result: string, member: any = { id: 'm1', status: 'confirmed' }) =>
    mocks.answerOwnInvite.mockResolvedValue({ data: { result, member, previous: 'pending' }, error: null });

  it('replay sends what the member saw and when they answered', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    const [queued] = await q.getPendingMutations();
    rpc('saved');
    const res = await q.processSyncQueue();
    expect(mocks.answerOwnInvite).toHaveBeenCalledWith('ev1', 'confirmed', {
      day: '2099-06-12', start: '21:00', occurrence: undefined, answeredAt: new Date(queued.timestamp).toISOString(),
    });
    expect(mocks.getEventWhen).not.toHaveBeenCalled();
    expect(mocks.respondToEventInvite).not.toHaveBeenCalled();
    expect(res.rsvpsSent).toEqual([expect.objectContaining({ eventId: 'ev1', status: 'confirmed' })]);
  });

  it('replay: moved since, nothing written, dropped as moved', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    rpc('moved');
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toEqual([expect.objectContaining({ reason: 'refused', error: 'BW_RSVP_DATE_MOVED' })]);
  });

  it('replay: a newer answer is there (stale), so this one leaves the queue quietly', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    rpc('stale', { id: 'm1', status: 'declined' });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toHaveLength(0);
    expect(res.rsvpsSent).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('replay: no signal for the call, stays queued', async () => {
    await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: false, meta: seen });
    mocks.answerOwnInvite.mockResolvedValue({ data: null, error: netError() });
    const res = await q.processSyncQueue();
    expect(res.droppedMutations).toHaveLength(0);
    expect(await r.pendingRsvps()).toHaveLength(1);
  });

  it('online: the moved event comes back refused as moved, nothing queued', async () => {
    rpc('moved');
    const out = await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: true, meta: seen });
    expect(out.kind).toBe('refused');
    expect((out as any).error.code).toBe('BW_RSVP_DATE_MOVED');
    expect(mocks.answerOwnInvite).toHaveBeenCalledWith('ev1', 'confirmed', { day: '2099-06-12', start: '21:00', occurrence: undefined });
    expect(await r.pendingRsvps()).toHaveLength(0);
  });

  it('online: saved returns the row; no signal keeps it on the phone', async () => {
    rpc('saved');
    expect(await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'confirmed', online: true, meta: seen }))
      .toEqual({ kind: 'sent', data: { id: 'm1', status: 'confirmed' } });
    mocks.answerOwnInvite.mockResolvedValue({ data: null, error: netError() });
    expect((await r.sendOrQueueRsvp({ membershipId: 'm1', status: 'declined', online: true, meta: seen })).kind).toBe('queued');
  });
});

describe('withWaitingAnswers', () => {
  it('shows the waiting answer on the user\'s own row only', () => {
    const map = { ev1: [{ userId: 'u1', status: 'pending' }, { userId: 'u2', status: 'pending' }] };
    const out = r.withWaitingAnswers(map, [{ membershipId: 'm1', status: 'confirmed', eventId: 'ev1' }], 'u1');
    expect(out.ev1).toEqual([{ userId: 'u1', status: 'confirmed' }, { userId: 'u2', status: 'pending' }]);
  });
});
