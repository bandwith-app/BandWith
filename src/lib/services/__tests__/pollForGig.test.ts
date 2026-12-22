/**
 * Dec 20 feedback 285: a poll for a gig's rehearsal asks the gig's booked
 * subs. The app links the poll to the gig once its dates are saved (291's
 * trigger then asks them), and locking a date in makes the rehearsal for that
 * gig and invites them. Made-up band (New York).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  log: [] as string[],
  linked: [] as unknown[],
  linkRefused: false,
  gig: null as string | null,
  gigError: null as null | { code?: string; message: string },
  inviteFails: 0,
  inviteOff: false,
  asked: [] as { event: string; subs: string[] }[],
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'select';
    let payload: any = null;
    let cols = '';
    const run = (single = false) => {
      if (table === 'rehearsal_polls') {
        if (op === 'insert') return { data: { id: payload.id ?? 'p1' }, error: null };
        if (op === 'update') {
          if ('for_event_id' in payload) {
            db.log.push('gig');
            db.linked.push(payload.for_event_id);
            return { data: db.linkRefused ? [] : [{ id: 'p1' }], error: null };
          }
          return { data: [{ id: 'p1' }], error: null };
        }
        if (cols === 'for_event_id') return db.gigError ? { data: null, error: db.gigError } : { data: { for_event_id: db.gig }, error: null };
        if (cols === 'carry') return { data: { carry: null }, error: null };
        if (single) return { data: { id: 'p1', band_id: 'b1', title: 'Wedding run-through', status: 'polling', invited_user_ids: [] }, error: null };
      }
      if (table === 'rehearsal_poll_options') {
        if (op === 'insert') db.log.push('dates');
        if (single) return { data: { id: 'o1', proposed_date: '2027-01-12', start_time: '19:00', end_time: '21:00' }, error: null };
      }
      if (table === 'band_members') return { data: [{ user_id: 'admin', role: 'admin' }, { user_id: 'bass', role: 'member' }], error: null };
      if (table === 'bands') return { data: { name: 'The Hudson Line' }, error: null };
      if (table === 'events') return { data: { title: 'Summer Wedding' }, error: null };
      return { data: [], error: null };
    };
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (res: (v: unknown) => void) => res(run());
        if (prop === 'single' || prop === 'maybeSingle') return async () => run(true);
        return (...args: unknown[]) => {
          if (prop === 'insert' || prop === 'update' || prop === 'delete' || prop === 'upsert') { op = String(prop); payload = args[0]; }
          if (prop === 'select' && op === 'select' && typeof args[0] === 'string') cols = args[0];
          return q;
        };
      },
    });
    return q;
  };
  const rpc = async (fn: string, args: any) => {
    if (fn === 'bw_gig_subs_for_rehearsal') return { data: [{ deputy_id: 'd-nina', name: 'Nina Alvarez' }, { deputy_id: 'd-sam', name: 'Sam Okafor' }], error: null };
    if (fn === 'bw_rehearsal_invite_subs') {
      if (db.inviteOff) return { data: null, error: { code: '22023', message: 'This rehearsal is off or over' } };
      if (db.inviteFails > 0) { db.inviteFails--; return { data: null, error: { message: 'network' } }; }
      db.asked.push({ event: args.p_event_id, subs: args.p_deputy_ids });
      return { data: [
        { request_id: 'r1', deputy_id: 'd-nina', name: 'Nina Alvarez', token: 'tok-nina', status: 'pending', channel: 'push' },
        { request_id: 'r2', deputy_id: 'd-sam', name: 'Sam Okafor', token: 'tok-sam', status: 'pending', channel: 'link' },
      ], error: null };
    }
    return { data: null, error: null };
  };
  return { supabase: { from, rpc }, getSafeUser: async () => ({ data: { user: { id: 'admin' } } }) };
});
const createEvent = vi.hoisted(() => vi.fn());
vi.mock('../events', () => ({ createEvent: (...a: unknown[]) => createEvent(...a) }));
vi.mock('../songs', () => ({ createSetlist: vi.fn(), deleteSetlist: vi.fn(async () => ({ error: null })) }));
const notify = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('../notifications', () => ({ createBulkNotifications: notify, createNotification: vi.fn() }));
vi.mock('../bandMemberFees', () => ({ attachMemberFees: async (rows: unknown[]) => rows }));

import { lockedInMessage } from '@/lib/pollSongsRetry';
import { clearUnsavedPartsForTests, retryUnsavedParts, unsavedParts } from '@/lib/unsavedEventParts';
import { clearRehearsalTellForTests, currentRehearsalTell } from '@/lib/rehearsalTell';
import { createOrPublishAdminPoll, finalizePollIntoRehearsal } from '../rehearsalPolls';

const publish = (forEventId?: string | null) =>
  createOrPublishAdminPoll({
    bandId: 'b1', adminId: 'admin', title: 'Wedding run-through', invitedUserIds: [], forEventId,
    timeSlots: [{ proposed_date: '2027-01-12', start_time: '19:00', end_time: '21:00' }],
  });
const lockIn = () => finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', adminId: 'admin' });

beforeEach(() => {
  Object.assign(db, { log: [], linked: [], linkRefused: false, gig: null, gigError: null, inviteFails: 0, inviteOff: false, asked: [] });
  vi.clearAllMocks();
  createEvent.mockResolvedValue({ data: { id: 'ev-new' }, error: null });
  clearUnsavedPartsForTests();
  clearRehearsalTellForTests();
});

describe('285: the poll and its gig', () => {
  it('is linked to the gig after its dates are saved, so whoever is asked finds them', async () => {
    const { error } = await publish('gig-1');
    expect(error).toBeNull();
    expect(db.linked).toEqual(['gig-1']);
    expect(db.log).toEqual(['dates', 'gig']);
  });

  it('no gig: nothing is linked', async () => {
    await publish(null);
    expect(db.linked).toEqual([]);
  });

  it('refused: said, and the poll’s id is kept for Try again', async () => {
    db.linkRefused = true;
    const { data, error } = await publish('gig-1');
    expect(error?.message).toBe('The poll is published, but the gig’s subs were not asked. Try again.');
    expect(data?.id).toBeTruthy();
  });
});

describe('285: a date is locked in', () => {
  it('the rehearsal is for the gig, its subs are asked, who was not emailed is listed', async () => {
    db.gig = 'gig-1';
    const { error, unsaved } = await lockIn();
    expect(error).toBeNull();
    expect(createEvent.mock.calls[0][0]).toMatchObject({ for_event_id: 'gig-1' });
    expect(db.asked).toEqual([{ event: 'ev-new', subs: ['d-nina', 'd-sam'] }]);
    expect(unsaved?.subs).toBeUndefined();
    await vi.waitFor(() => expect(currentRehearsalTell()).toMatchObject({ what: 'invite', gigTitle: 'Summer Wedding', whenLabel: 'Tue, Jan 12 · 7 PM' }));
    expect(currentRehearsalTell()?.subs.map((s) => s.name)).toEqual(['Sam Okafor']);
  });

  // Train 3 review, low 3: the gig was called off meanwhile. Try again can never work, so it goes, in words.
  it('refused for good: Try again says why and the part leaves', async () => {
    db.gig = 'gig-1';
    db.inviteOff = true;
    await lockIn();
    expect(unsavedParts('ev-new').map((p) => p.key)).toEqual(['subs']);
    await expect(retryUnsavedParts('ev-new')).rejects.toThrow('The subs weren’t asked: the gig or the rehearsal is off, over, or still a draft or a quote.');
    expect(unsavedParts('ev-new')).toEqual([]);
    expect(db.asked).toEqual([]);
  });

  it('a poll without a gig asks nobody else', async () => {
    await lockIn();
    expect(createEvent.mock.calls[0][0]).not.toHaveProperty('for_event_id');
    expect(db.asked).toEqual([]);
  });

  it('the subs could not be asked: said, and kept on the rehearsal with Try again', async () => {
    db.gig = 'gig-1';
    db.inviteFails = 1;
    const { unsaved } = await lockIn();
    expect(lockedInMessage(unsaved)).toMatchObject({ type: 'error', text: expect.stringMatching(/subs weren’t asked/) });
    expect(unsavedParts('ev-new').map((p) => p.key)).toEqual(['subs']);
    expect(await retryUnsavedParts('ev-new')).toBe(true);
    expect(db.asked).toHaveLength(1);
  });

  it('the gig cannot be read: nothing is made (a rehearsal without its subs would be silent)', async () => {
    db.gigError = { code: '57014', message: 'timeout' };
    const { error } = await lockIn();
    expect(error).toBeTruthy();
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('a database before 291: as before', async () => {
    db.gigError = { code: '42703', message: 'column does not exist' };
    expect((await lockIn()).error).toBeNull();
  });
});
