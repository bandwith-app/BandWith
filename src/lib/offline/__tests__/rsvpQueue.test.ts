// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * C-14 (audit 12-15): accepting a gig invite offline showed "confirmed"
 * while nothing was saved and the admin never heard. The answer is queued
 * on the phone now, sent on reconnect, and a server refusal comes back.
 */
const mocks = vi.hoisted(() => ({
  respondToEventInvite: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}));

vi.mock('@/lib/services/events', () => ({
  respondToEventInvite: mocks.respondToEventInvite,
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

describe('withWaitingAnswers', () => {
  it('shows the waiting answer on the user\'s own row only', () => {
    const map = { ev1: [{ userId: 'u1', status: 'pending' }, { userId: 'u2', status: 'pending' }] };
    const out = r.withWaitingAnswers(map, [{ membershipId: 'm1', status: 'confirmed', eventId: 'ev1' }], 'u1');
    expect(out.ev1).toEqual([{ userId: 'u1', status: 'confirmed' }, { userId: 'u2', status: 'pending' }]);
  });
});
