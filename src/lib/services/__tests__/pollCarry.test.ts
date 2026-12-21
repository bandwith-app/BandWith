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
      if (table === 'rehearsal_polls' && op === 'select' && cols === 'carry') return { data: { carry: db.carry }, error: null };
      if (table === 'rehearsal_polls' && op === 'select' && single) {
        return { data: { id: 'p1', band_id: 'b1', title: 'Extra rehearsal', status: 'polling', invited_user_ids: [] }, error: null };
      }
      if (table === 'rehearsal_poll_options' && single) return { data: { id: 'o1', proposed_date: '2026-12-01', start_time: '19:00', end_time: '21:00' }, error: null };
      if (table === 'rehearsal_polls' && op === 'update') return { data: [{ id: 'p1' }], error: null };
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
vi.mock('../../supabase', () => import('@/lib/supabase'));
const createEvent = vi.hoisted(() => vi.fn());
vi.mock('../events', () => ({ createEvent: (...a: unknown[]) => createEvent(...a) }));
vi.mock('../songs', () => ({ createSetlist: vi.fn(), deleteSetlist: vi.fn(async () => ({ error: null })) }));
vi.mock('../notifications', () => ({ createBulkNotifications: vi.fn(async () => ({ error: null })), createNotification: vi.fn() }));
vi.mock('../bandMemberFees', () => ({ attachMemberFees: async (rows: unknown[]) => rows }));
const syncEventTasks = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock('../eventTasks', async (orig) => ({ ...(await orig<typeof import('../eventTasks')>()), syncEventTasks }));

import { createOrPublishAdminPoll, finalizePollIntoRehearsal, type PollCarry } from '../rehearsalPolls';

const CARRY: PollCarry = {
  tasks: [{ title: 'Bring the new charts', dueOffset: -1 }, { title: 'Book the room', assignedTo: 'bass' }],
  recurrence: 'weekly',
  seriesEnd: { mode: 'after', times: 4 },
};

beforeEach(() => {
  db.inserted.length = 0;
  db.carry = null;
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

  it('a poll with no carry makes a plain one-off rehearsal with no tasks', async () => {
    await finalizePollIntoRehearsal({ pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' });
    const made = createEvent.mock.calls[0][0] as { is_recurring?: boolean };
    expect(made.is_recurring).toBeUndefined();
    expect(syncEventTasks).not.toHaveBeenCalled();
  });
});
