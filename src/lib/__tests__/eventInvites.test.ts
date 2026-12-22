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
  supabase: {
    from: (t: string) => server.db.from(t),
    // bw_event_member_money: the fees as saved now.
    rpc: async () => (server.db.fail.fees?.shift() ? { data: null, error: { message: 'no' } } : { data: server.db.tables.fees ?? [], error: null }),
  },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { notifyEventMembersCreated } from '@/lib/services/notifications';
import { inviteFees, sendOrKeepInvites, type SendInvites } from '@/lib/eventInvites';
import { accountEpoch, setDeviceAccount } from '@/lib/deviceAccount';
import app from '@/app/AuthenticatedApp.tsx?raw';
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

describe('audit of #760: a cancelled gig', () => {
  it('who is added to it is not invited, and nothing is left to send', async () => {
    Object.assign(server.db.tables.events[0], { status: 'cancelled' });
    expect(await sendOrKeepInvites('e1', ['sam'], send, 'me')).toBe(true);
    expect(told()).toEqual([]);
    expect(unsavedParts('e1')).toHaveLength(0);
  });

  it('on again: invited as always', async () => {
    Object.assign(server.db.tables.events[0], { status: 'confirmed' });
    expect(await sendOrKeepInvites('e1', ['sam'], send, 'me')).toBe(true);
    expect(told()).toEqual(['sam']);
  });
});

describe('T3: a late invite names the fee as it is now', () => {
  const priced = (typed: Record<string, number>, tbd = false): SendInvites => (ids, now) =>
    notifyEventMembersCreated('b1', 'e1', 'Club night', '2099-12-01', '20:00', 'gig', 'me', 'Ada', ids, { ...inviteFees(typed, tbd, now), once: true });
  const invite = () => (server.db.tables.notifications ?? [])[0];

  it('changed since the first try', async () => {
    server.db.fail.notifications = [{ error: offline }];
    expect(await sendOrKeepInvites('e1', ['sam'], priced({ sam: 100 }), 'me')).toBe(false);
    server.db.tables.fees = [{ event_id: 'e1', user_id: 'sam', fee: 200, paid_at: null }];
    expect(await retryUnsavedParts('e1')).toBe(true);
    expect(invite().data.member_fee).toBe(200);
    expect(invite().body).toContain('200');
  });

  it('decided since: no longer "to be discussed"', async () => {
    server.db.fail.notifications = [{ error: offline }];
    await sendOrKeepInvites('e1', ['sam'], priced({}, true), 'me');
    server.db.tables.fees = [{ event_id: 'e1', user_id: 'sam', fee: 150, paid_at: null }];
    await retryUnsavedParts('e1');
    expect(invite().body).not.toContain('to be discussed');
    expect(invite().data.fee_tbd).toBeUndefined();
  });

  it('not readable: kept, nothing sent with an old fee', async () => {
    server.db.fail.notifications = [{ error: offline }];
    await sendOrKeepInvites('e1', ['sam'], priced({ sam: 100 }), 'me');
    server.db.fail.fees = [{ error: offline }];
    expect(await retryUnsavedParts('e1')).toBe(false);
    expect(told()).toEqual([]);
    expect(unsavedParts('e1')).toHaveLength(1);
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

// Review of the audit's M4: the lineup was still saving as its account left.
describe('the account left during the save', () => {
  beforeEach(() => setDeviceAccount('me'));

  it('before the invites: not sent as the next one, nor kept for them', async () => {
    const epoch = accountEpoch();
    setDeviceAccount(null);
    server.db.fail.notifications = [{ error: offline }];
    expect(await sendOrKeepInvites('e1', ['sam'], send, 'me', { epoch })).toBe(false);
    setDeviceAccount('other');
    expect(unsavedParts('e1')).toEqual([]);
    expect(await sendOrKeepInvites('e1', ['sam'], send, 'me', { epoch })).toBe(false);
    expect([told(), unsavedParts('e1')]).toEqual([[], []]);
  });

  // #760's read of a cancelled gig comes first: the account is the one that asked, not the one in after it.
  it('while the gig is being checked: not sent as the next one, nor kept for them', async () => {
    const sending = sendOrKeepInvites('e1', ['sam'], send, 'me');
    setDeviceAccount('other');
    expect(await sending).toBe(false);
    expect([told(), unsavedParts('e1')]).toEqual([[], []]);
  });

  it('during a Try again: not sent as the next one, and not said to be sent', async () => {
    server.db.fail.notifications = [{ error: offline }];
    await sendOrKeepInvites('e1', ['sam'], send, 'me', { epoch: accountEpoch() });
    const part = unsavedParts('e1')[0];
    setDeviceAccount('other');
    expect(await part.retry()).toBe(false);
    expect(told()).toEqual([]);
  });

  it('the gig form hands over the account its save began with, in every place', () => {
    const calls = app.match(/sendOrKeepInvites\(.*/g)!.filter((c) => c.includes('notifyEventMembersCreated'));
    expect(calls).toHaveLength(2);
    calls.forEach((c) => expect(c).toMatch(/user\.id, \{ (wholeBand, )?epoch \}\);$/));
    expect(app).toMatch(/const handleEventCreate = async \(data: any\): Promise<boolean> => \{\n    const epoch = accountEpoch\(\);/);
    expect(app.match(/putUnsavedPart\((editId|createdId), part, epoch\)/g)).toHaveLength(2);
  });
});
