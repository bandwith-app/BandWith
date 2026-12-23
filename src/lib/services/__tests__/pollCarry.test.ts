/**
 * Dec 20 feedback 104: what New rehearsal set that a poll has no column for
 * (tasks, the repeat and its end) is stored with the published poll
 * (rehearsal_polls.carry, migration 288) and comes back on the rehearsal when
 * the date is locked in.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  inserted: [] as Record<string, unknown>[],
  carry: null as unknown,
  carryError: null as null | { code?: string; message: string },
  votes: [] as { user_id: string }[],
  invited: [] as string[],
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'select';
    let payload: any = null;
    let cols = '';
    const run = (single = false) => {
      if (table === 'rehearsal_polls' && op === 'insert') {
        db.inserted.push(payload);
        return { data: { id: payload.id }, error: null };
      }
      if (table === 'rehearsal_polls' && op === 'select' && cols === 'carry') return db.carryError ? { data: null, error: db.carryError } : { data: { carry: db.carry }, error: null };
      if (table === 'rehearsal_polls' && op === 'select' && single) {
        return { data: { id: 'p1', band_id: 'b1', title: 'Extra rehearsal', status: 'polling', invited_user_ids: db.invited }, error: null };
      }
      if (table === 'rehearsal_poll_options' && single) return { data: { id: 'o1', proposed_date: '2026-12-01', start_time: '19:00', end_time: '21:00' }, error: null };
      if (table === 'rehearsal_polls' && op === 'update') return { data: [{ id: 'p1' }], error: null };
      if (table === 'rehearsal_poll_votes') return { data: db.votes, error: null };
      if (table === 'band_members') return { data: [{ user_id: 'admin', role: 'admin' }, { user_id: 'bass', role: 'member' }], error: null };
      return { data: [], error: null };
    };
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (res: (v: unknown) => void) => res(run());
        if (prop === 'single' || prop === 'maybeSingle') return async () => run(true);
        return (...args: unknown[]) => {
          if (prop === 'insert' || prop === 'update' || prop === 'delete' || prop === 'upsert') { op = String(prop); payload = args[0]; }
          if (prop === 'select' && typeof args[0] === 'string') cols = args[0];
          return q;
        };
      },
    });
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: null, error: null }) }, getSafeUser: async () => ({ data: { user: { id: 'admin' } } }) };
});
const createEvent = vi.hoisted(() => vi.fn());
vi.mock('../events', () => ({ createEvent: (...a: unknown[]) => createEvent(...a) }));
vi.mock('../songs', () => ({ createSetlist: vi.fn(), deleteSetlist: vi.fn(async () => ({ error: null })) }));
const bulk = vi.hoisted(() => vi.fn(async (_rows: unknown) => ({ error: null })));
vi.mock('../notifications', () => ({ createBulkNotifications: bulk, createNotification: vi.fn() }));
vi.mock('../bandMemberFees', () => ({ attachMemberFees: async (rows: unknown[]) => rows }));
const syncEventTasks = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('../eventTasks', async (orig) => ({ ...(await orig<typeof import('../eventTasks')>()), syncEventTasks }));

import { lockedInMessage } from '@/lib/pollSongsRetry';
import { unsavedParts, retryUnsavedParts, clearUnsavedPartsForTests } from '@/lib/unsavedEventParts';
import { createOrPublishAdminPoll, finalizePollIntoRehearsal, type PollCarry } from '../rehearsalPolls';

const CARRY: PollCarry = {
  tasks: [{ title: 'Bring the new charts', dueOffset: -1 }, { title: 'Book the room', assignedTo: 'bass' }],
  recurrence: 'weekly',
  seriesEnd: { mode: 'after', times: 4 },
};

beforeEach(() => {
  db.inserted.length = 0;
  db.carry = null;
  db.carryError = null;
  db.votes = [];
  db.invited = [];
  bulk.mockClear();
  clearUnsavedPartsForTests();
  createEvent.mockReset();
  createEvent.mockResolvedValue({ data: { id: 'e1' }, error: null });
  syncEventTasks.mockClear();
});

describe('what New rehearsal set travels with the published poll (104)', () => {
  it('the poll is saved with its carry', async () => {
    await createOrPublishAdminPoll({
      bandId: 'b1',
      adminId: 'admin',
      title: 'Extra rehearsal',
      clientId: '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b',
      carry: CARRY,
      timeSlots: [{ proposed_date: '2099-12-07', start_time: '20:00' }],
    });
    expect(db.inserted).toHaveLength(1);
    expect(db.inserted[0].carry).toEqual(CARRY);
  });

  it('a poll without anything to carry sends no carry', async () => {
    await createOrPublishAdminPoll({ bandId: 'b1', adminId: 'admin', title: 'Extra', clientId: '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4c', timeSlots: [{ proposed_date: '2099-12-07', start_time: '20:00' }] });
    expect(db.inserted[0]).not.toHaveProperty('carry');
  });

  it('locking the date in puts the tasks and the repeat on the rehearsal', async () => {
    db.carry = CARRY;
    const { error } = await finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });
    expect(error).toBeNull();
    const made = createEvent.mock.calls[0][0] as { is_recurring?: boolean; recurrence_rule?: Record<string, unknown> };
    expect(made.is_recurring).toBe(true);
    expect(made.recurrence_rule).toMatchObject({ frequency: 'weekly', interval: 1, count: 3 });
    expect(syncEventTasks).toHaveBeenCalledTimes(1);
    const [eventId, drafts, date] = syncEventTasks.mock.calls[0] as unknown as [string, { title: string; dueOffset?: number; assignedTo?: string | null }[], string];
    expect(eventId).toBe('e1');
    expect(date).toBe('2026-12-01');
    expect(drafts.map((d) => d.title)).toEqual(['Bring the new charts', 'Book the room']);
    expect(drafts[0].dueOffset).toBe(-1);
    expect(drafts[1].assignedTo).toBe('bass');
  });

  it('everyone still in the band is on their to-do again, with Required and the day picked', async () => {
    db.carry = { tasks: [{ title: 'Rent PA', dueDate: '2026-11-20', assignedTo: 'admin', assigneeIds: ['admin', 'bass', 'gone'], required: true }] };
    await finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });
    const drafts = (syncEventTasks.mock.calls[0] as unknown as [string, unknown[]])[1];
    expect(drafts).toMatchObject([{ title: 'Rent PA', dueDate: '2026-11-20', assigneeIds: ['admin', 'bass'], required: true }]);
  });

  it('a to-do stays with someone in the band who was not asked for a date', async () => {
    db.invited = ['admin'];
    db.carry = { tasks: [{ title: 'Rent PA', assignedTo: 'bass', assigneeIds: ['bass', 'gone'] }] };
    await finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });
    expect((syncEventTasks.mock.calls[0] as unknown as [string, unknown[]])[1]).toMatchObject([{ assigneeIds: ['bass'] }]);
  });

  it('a poll with no carry makes a plain one-off rehearsal with no tasks', async () => {
    await finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });
    const made = createEvent.mock.calls[0][0] as { is_recurring?: boolean };
    expect(made.is_recurring).toBeUndefined();
    expect(syncEventTasks).not.toHaveBeenCalled();
  });
});

// Review M4: what the poll carried is never lost in silence.
describe('the carry at lock-in: said when it does not arrive', () => {
  const lockIn = () => finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });

  it('to-dos refused: reported, said, and kept for Try again', async () => {
    db.carry = CARRY;
    syncEventTasks.mockResolvedValueOnce({ error: new Error('refused') } as never);
    const res = await lockIn();
    expect(res.unsaved).toEqual({ songs: 0, link: false, tasks: 2 });
    expect(lockedInMessage(res.unsaved)).toEqual({ text: 'Rehearsal confirmed, but its to-dos weren’t saved. Open it to try again.', type: 'error' });
    expect(unsavedParts('e1').map((p) => [p.key, p.count])).toEqual([['tasks', 2]]);
    expect(await retryUnsavedParts('e1')).toBe(true);
    const [first, second] = syncEventTasks.mock.calls as unknown as [string, { title: string }[]][];
    expect(second[1].map((d) => d.title)).toEqual(first[1].map((d) => d.title));
  });

  it('the carry cannot be read: no rehearsal without it', async () => {
    db.carryError = { message: 'Failed to fetch' };
    const res = await lockIn();
    expect(res.error).toBeTruthy();
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('a database before 288 has no carry column: a plain rehearsal', async () => {
    db.carryError = { code: '42703', message: 'column rehearsal_polls.carry does not exist' };
    const res = await lockIn();
    expect(res.error).toBeNull();
    expect(createEvent).toHaveBeenCalledTimes(1);
  });
});

// Audit of #760, M2: a vote answers for the date voted, never for every week after it.
describe('a rehearsal that repeats: who voted is asked for the series', () => {
  const lockIn = () => finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });
  const statusOf = (id: string) => (createEvent.mock.calls[0][1] as { user_id: string; status: string }[]).find((r) => r.user_id === id)?.status;
  const notice = () => (bulk.mock.calls[0][0] as { user_id: string; body: string; data: Record<string, unknown> }[])[0];

  it('the voter is not going by itself: one notice says the series and asks', async () => {
    db.carry = CARRY;
    db.votes = [{ user_id: 'bass' }];
    await lockIn();
    expect(statusOf('bass')).toBe('pending');
    expect(statusOf('admin')).toBe('confirmed');
    expect(bulk).toHaveBeenCalledTimes(1);
    expect(notice().user_id).toBe('bass');
    expect(notice().body).toMatch(/ Repeats every week until Tue, Dec 22\. Can you make it\?$/);
    expect(notice().data.repeat).toEqual({ every: 'weekly', until: '2026-12-22' });
  });

  it('one rehearsal: a vote is a yes, as before', async () => {
    db.votes = [{ user_id: 'bass' }];
    await lockIn();
    expect(statusOf('bass')).toBe('confirmed');
    expect(notice().body).not.toContain('Repeats');
    expect(notice().data).not.toHaveProperty('repeat');
  });

  it('a series that ends by the date picked is one rehearsal', async () => {
    db.carry = { recurrence: 'weekly', seriesEnd: { mode: 'on', until: '2026-12-01' } };
    db.votes = [{ user_id: 'bass' }];
    await lockIn();
    expect(statusOf('bass')).toBe('confirmed');
    expect(notice().data).not.toHaveProperty('repeat');
  });
});
