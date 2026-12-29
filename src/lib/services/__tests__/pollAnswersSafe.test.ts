import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Cases 273 and 274 (Dec 20 feedback): votes and dates of a poll are never lost by a write that
 * fails half way.
 * - 273 Delete poll: it deleted the votes, then the dates, then the poll, in three requests. The
 *   last one failing left the poll with no votes and no dates. Now one request (the poll row; the
 *   database's ON DELETE CASCADE takes its dates and votes with it, all or nothing).
 * - 274 "None work": it cleared my votes first, then stored the answer. The second failing left
 *   no votes and no answer. Now the answer is stored first, the votes go after it, and if they
 *   can't, the answer is taken back: my votes are still there.
 */
const log: string[] = [];
let fail: Record<string, { code?: string; message: string }> = {};
let rows: Record<string, unknown[]> = {};

const query = (table: string) => {
  let op = 'select';
  const filters: string[] = [];
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => void) => {
          log.push(`${table}.${op}${filters.length ? `[${filters.join(',')}]` : ''}`);
          return res({ data: rows[`${table}.${op}`] ?? null, error: fail[`${table}.${op}`] ?? null });
        };
      }
      return (...args: unknown[]) => {
        if (prop === 'insert' || prop === 'delete' || prop === 'upsert' || prop === 'update') op = String(prop);
        else if (prop === 'eq') filters.push(`${String(args[0])}:${String(args[1])}`);
        else if (prop === 'in') filters.push(`${String(args[0])}:${(args[1] as string[]).join('+')}`);
        return q;
      };
    },
  });
  return q;
};

vi.mock('../../supabase', () => ({ supabase: { from: (t: string) => query(t) } }));
vi.mock('../events', () => ({ createEvent: vi.fn() }));
vi.mock('../songs', () => ({ createSetlist: vi.fn(), deleteSetlist: vi.fn() }));
vi.mock('../notifications', () => ({ createBulkNotifications: vi.fn() }));

import { deletePoll, markPollUnavailable } from '../rehearsalPolls';

beforeEach(() => {
  log.length = 0;
  fail = {};
  rows = {};
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('case 273: deleting a poll is all or nothing', () => {
  it('one request: the poll row (its dates and votes go with it on the server)', async () => {
    rows['rehearsal_polls.delete'] = [{ id: 'p1' }];
    expect(await deletePoll('p1')).toEqual({ error: null });
    expect(log).toEqual(['rehearsal_polls.delete[id:p1]']);
  });

  it('the delete fails: votes and dates were never touched, the error comes back', async () => {
    fail['rehearsal_polls.delete'] = { code: '', message: 'Failed to fetch' };
    const { error } = await deletePoll('p1');
    expect(error).toBeTruthy();
    expect(log.some((l) => l.startsWith('rehearsal_poll_votes'))).toBe(false);
    expect(log.some((l) => l.startsWith('rehearsal_poll_options'))).toBe(false);
  });

  it('refused quietly (0 rows deleted, cancel refused too) is not "deleted"', async () => {
    rows['rehearsal_polls.delete'] = [];
    rows['rehearsal_polls.update'] = [];
    const { error } = await deletePoll('p1');
    expect(error).toBeTruthy();
    expect(log.some((l) => l.startsWith('rehearsal_poll_votes'))).toBe(false);
  });
});

describe('case 274: "None work" keeps my votes until the answer is saved', () => {
  it('the answer is stored first, then the votes go', async () => {
    expect(await markPollUnavailable('p1', 'u1', ['o2', 'o3'])).toEqual({ stored: true, error: null });
    expect(log).toEqual([
      'rehearsal_poll_unavailable.upsert',
      'rehearsal_poll_votes.delete[poll_id:p1,user_id:u1,option_id:o2+o3]',
    ]);
  });

  it('no date left to take back: the answer alone', async () => {
    await markPollUnavailable('p1', 'u1', []);
    expect(log).toEqual(['rehearsal_poll_unavailable.upsert']);
  });

  it('the answer is not stored: my votes are not touched', async () => {
    fail['rehearsal_poll_unavailable.upsert'] = { code: '', message: 'Failed to fetch' };
    const { error } = await markPollUnavailable('p1', 'u1', ['o2', 'o3']);
    expect(error).toBeTruthy();
    expect(log).toEqual(['rehearsal_poll_unavailable.upsert']);
  });

  it('the votes cannot be cleared: the answer is taken back, the votes stay', async () => {
    fail['rehearsal_poll_votes.delete'] = { code: '', message: 'Failed to fetch' };
    const { error } = await markPollUnavailable('p1', 'u1', ['o2', 'o3']);
    expect(error).toBeTruthy();
    expect(log).toEqual([
      'rehearsal_poll_unavailable.upsert',
      'rehearsal_poll_votes.delete[poll_id:p1,user_id:u1,option_id:o2+o3]',
      'rehearsal_poll_unavailable.delete[poll_id:p1,user_id:u1]',
    ]);
  });
});
