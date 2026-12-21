// @vitest-environment jsdom
/**
 * Re-check of #742 (R2, R5, R6, R7): invites sent again never reach anyone twice, skip who has
 * answered, keep who is still to be told and say where and when the gig is now.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, type FakeDb } from './fakeDb';

const server = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t: string) => server.db.from(t) },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { notifyEventMembersCreated } from '@/lib/services/notifications';
import { sendOrKeepInvites, type SendInvites } from '@/lib/eventInvites';
import { clearUnsavedPartsForTests, retryUnsavedParts, unsavedParts } from '@/lib/unsavedEventParts';

const send: SendInvites = (ids, now) =>
  notifyEventMembersCreated('b1', 'e1', now?.title ?? 'Club night', now?.date ?? '2099-12-01', now ? now.time : '20:00', 'gig', 'me', 'Ada', ids, {
    venue: now ? now.venue : 'Old Room',
    once: true,
  });
const told = () => (server.db.tables.notifications ?? []).map((n) => n.user_id).sort();
const offline = { message: 'Failed to fetch' };
const member = (user_id: string, status = 'pending') => ({ id: `em-${user_id}`, event_id: 'e1', user_id, status });

beforeEach(() => {
  clearUnsavedPartsForTests();
  server.db = fakeDb({
    events: [{ id: 'e1', title: 'Club night', event_date: '2099-12-01', start_time: '20:00:00', venue_name: 'Old Room' }],
    event_members: [member('me', 'confirmed'), member('sam'), member('nina')],
    band_members: ['me', 'sam', 'nina'].map((user_id) => ({ band_id: 'b1', user_id, is_active: true })),
  });
});

describe('R2: one notification per event and person', () => {
  it('the insert reached the server and its answer was lost: Try again writes nothing twice', async () => {
    server.db.fail.notifications = [{ error: offline, lands: true }];
    expect(await sendOrKeepInvites('e1', ['sam', 'nina'], send, 'me')).toBe(false);
    expect(await retryUnsavedParts('e1')).toBe(true);
    expect(told()).toEqual(['nina', 'sam']);
  });

  it('one already written does not hide the others', async () => {
    await send(['sam']);
    expect((await send(['sam', 'nina']))).toEqual({ error: null });
    expect(told()).toEqual(['nina', 'sam']);
  });

  it('taken off and added again is a new invitation', async () => {
    await send(['sam']);
    server.db.tables.event_members = [{ ...member('sam'), id: 'em-sam-2' }];
    await send(['sam']);
    expect(told()).toEqual(['sam', 'sam']);
  });
});

describe('the invites kept for Try again', () => {
  const keep = async (ids: string[], wholeBand = false) => {
    server.db.fail.notifications = [{ error: offline }];
    expect(await sendOrKeepInvites('e1', ids, send, 'me', { wholeBand })).toBe(false);
  };

  it('R5: who has answered meanwhile is not invited', async () => {
    await keep(['sam', 'nina']);
    server.db.tables.event_members[1].status = 'confirmed';
    expect(await retryUnsavedParts('e1')).toBe(true);
    expect(told()).toEqual(['nina']);
  });

  it('R6: the whole band is kept by name, also after one is invited by hand', async () => {
    server.db.tables.event_members = [];
    await keep(['me', 'sam', 'nina'], true);
    expect(unsavedParts('e1')[0].count).toBe(2);
    await sendOrKeepInvites('e1', ['sam'], send, 'me');
    expect(unsavedParts('e1')[0].ids).toEqual(['nina']);
    expect(await retryUnsavedParts('e1')).toBe(true);
    expect(told()).toEqual(['nina', 'sam']);
  });

  it('R7: they carry the time and place the gig has now', async () => {
    await keep(['sam']);
    Object.assign(server.db.tables.events[0], { start_time: '21:30:00', venue_name: 'New Hall', event_date: '2099-12-03' });
    expect(await retryUnsavedParts('e1')).toBe(true);
    const body = server.db.tables.notifications[0].body as string;
    expect(body).toContain('New Hall');
    expect(body).toContain('9:30 PM');
    expect(body).toContain('Dec 3');
  });
});
