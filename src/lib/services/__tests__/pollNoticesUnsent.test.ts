/**
 * Dec 20 feedback 272: notices that could not be written (createBulkNotifications
 * returns its error, it doesn't throw) were ignored: "published to band!",
 * "Proposal sent", "Rehearsal scheduled" with nobody told. What was saved
 * stays saved; the result says the notices are missing, and sending them
 * again works.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  polls: new Map<string, Record<string, unknown>>(),
  options: [] as Record<string, unknown>[],
  membersFail: 0,
  inserts: [] as string[],
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'select';
    let payload: any = null;
    const filters: Record<string, unknown> = {};
    const run = () => {
      if (table === 'rehearsal_polls' && op === 'insert') {
        db.inserts.push('poll');
        const row = { id: payload.id ?? `gen-${db.polls.size + 1}`, ...payload };
        if (db.polls.has(row.id)) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "rehearsal_polls_pkey"' } };
        db.polls.set(row.id, row);
        return { data: { id: row.id }, error: null };
      }
      if (table === 'rehearsal_polls') return { data: db.polls.get(filters.id as string) ?? null, error: null };
      if (table === 'rehearsal_poll_options' && op === 'insert') {
        db.inserts.push('options');
        db.options.push(...payload);
        return { data: payload, error: null };
      }
      if (table === 'rehearsal_poll_options') return { data: db.options.filter((o) => o.poll_id === filters.poll_id), error: null };
      if (table === 'band_members') {
        if (db.membersFail > 0) { db.membersFail--; return { data: null, error: { message: 'network' } }; }
        return { data: [{ user_id: 'admin' }, { user_id: 'bass' }, { user_id: 'drums' }], error: null };
      }
      return { data: [], error: null };
    };
    const q: any = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') return (res: (v: unknown) => void) => res(run());
        if (prop === 'single' || prop === 'maybeSingle') return async () => run();
        return (...args: unknown[]) => {
          if (prop === 'insert' || prop === 'update' || prop === 'delete') { op = String(prop); payload = args[0]; }
          if (prop === 'eq') filters[String(args[0])] = args[1];
          return q;
        };
      },
    });
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: null, error: null }) } };
});
vi.mock('../events', () => ({ createEvent: vi.fn() }));
const notify = vi.hoisted(() => vi.fn(async (_rows: unknown, _o?: unknown): Promise<{ error: unknown }> => ({ error: null })));
vi.mock('../notifications', () => ({ createBulkNotifications: notify, createNotification: vi.fn() }));

import { createMemberRehearsalProposal, createOrPublishAdminPoll } from '../rehearsalPolls';

const REQ = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const publishArgs = {
  bandId: 'band-A',
  adminId: 'admin',
  title: 'Extra rehearsal',
  invitedUserIds: [] as string[],
  clientId: REQ,
  timeSlots: [{ proposed_date: '2099-12-07', start_time: '20:00', end_time: '22:00' }],
};

beforeEach(() => {
  db.polls.clear();
  db.options.length = 0;
  db.inserts.length = 0;
  db.membersFail = 0;
  notify.mockReset();
  notify.mockResolvedValue({ error: null });
});

describe('notices not written (272)', () => {
  it('the notice and the pop-up name the poll', async () => {
    await createOrPublishAdminPoll(publishArgs);
    expect((notify.mock.calls[0][0] as { title: string }[])[0].title).toBe('Vote on "Extra rehearsal"');
  });

  it('publish: the poll is saved, the result says the band was not told; Publish again only sends them', async () => {
    notify.mockResolvedValueOnce({ error: { message: 'insert failed' } });
    const first = await createOrPublishAdminPoll(publishArgs);
    expect((first.error as { code?: string } | null)?.code).toBe('poll_notify_failed');
    expect(db.polls.has(REQ)).toBe(true);
    const again = await createOrPublishAdminPoll(publishArgs);
    expect(again.error).toBeNull();
    expect(notify).toHaveBeenCalledTimes(2);
    expect(db.inserts.filter((x) => x === 'poll')).toHaveLength(2); // the retry's insert finds the poll (23505)
    expect(db.polls.size).toBe(1);
  });

  it('proposal: saved, the result carries the unsent notices; Send it again writes them', async () => {
    notify.mockResolvedValueOnce({ error: { message: 'insert failed' } });
    const res = await createMemberRehearsalProposal({ bandId: 'band-A', userId: 'bass', title: 'Tighten the wedding set' });
    expect(res.error).toBeNull();
    expect(res.data).toBeTruthy();
    expect(res.unsent).toBeTruthy();
    expect(await res.unsent!.retry()).toBe(true);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('proposal told: nothing unsent', async () => {
    const res = await createMemberRehearsalProposal({ bandId: 'band-A', userId: 'bass', title: 'Tighten the wedding set' });
    expect(res.unsent).toBeUndefined();
  });
});
