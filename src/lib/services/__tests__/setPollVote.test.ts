import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Every call: "<table>.<op>[filters]"; `fail` maps "<table>.<op>" to the error it returns. */
const log: string[] = [];
let fail: Record<string, { code?: string; message: string }> = {};
/** What "<table>.<op>" returns as data (a delete … select() gives the rows removed). */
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
        if (prop === 'insert' || prop === 'delete' || prop === 'upsert') op = String(prop);
        else if (prop === 'eq') filters.push(`${String(args[0])}:${String(args[1])}`);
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

import { setPollVote } from '../rehearsalPolls';

beforeEach(() => {
  log.length = 0;
  fail = {};
  rows = {};
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('setPollVote (a set, not a toggle)', () => {
  it('voting inserts the vote and drops "None work"', async () => {
    expect(await setPollVote('p1', 'o1', 'u1', true)).toEqual({ error: null });
    expect(log).toEqual([
      'rehearsal_poll_unavailable.delete[poll_id:p1,user_id:u1]',
      'rehearsal_poll_votes.insert',
    ]);
  });

  it('A20: "None work" not dropped (a lost request): no vote is written and the error comes back', async () => {
    fail['rehearsal_poll_unavailable.delete'] = { code: '', message: 'Failed to fetch' };
    const { error } = await setPollVote('p1', 'o1', 'u1', true);
    expect(error).toMatchObject({ message: 'Failed to fetch' });
    expect(log).not.toContain('rehearsal_poll_votes.insert');
  });

  it('A20: the vote refused after "None work" was dropped: the answer is put back, the error comes back', async () => {
    rows['rehearsal_poll_unavailable.delete'] = [{ poll_id: 'p1' }];
    fail['rehearsal_poll_votes.insert'] = { code: '42501', message: 'voting closed' };
    const { error } = await setPollVote('p1', 'o1', 'u1', true);
    expect(error).toMatchObject({ code: '42501' });
    expect(log).toEqual([
      'rehearsal_poll_unavailable.delete[poll_id:p1,user_id:u1]',
      'rehearsal_poll_votes.insert',
      'rehearsal_poll_unavailable.upsert',
    ]);
  });

  it('A20: no "None work" answer to start with: a refused vote writes nothing back', async () => {
    fail['rehearsal_poll_votes.insert'] = { code: '42501', message: 'voting closed' };
    await setPollVote('p1', 'o1', 'u1', true);
    expect(log).not.toContain('rehearsal_poll_unavailable.upsert');
  });

  it('a vote already there counts as done', async () => {
    fail['rehearsal_poll_votes.insert'] = { code: '23505', message: 'duplicate key' };
    expect((await setPollVote('p1', 'o1', 'u1', true)).error).toBeNull();
  });

  it('taking a vote back deletes only that option\'s vote, even when it is already gone', async () => {
    expect(await setPollVote('p1', 'o1', 'u1', false)).toEqual({ error: null });
    expect(log).toEqual(['rehearsal_poll_votes.delete[option_id:o1,user_id:u1]']);
  });

  it('returns the error a refused write gives', async () => {
    fail['rehearsal_poll_votes.insert'] = { code: '42501', message: 'voting closed' };
    const { error } = await setPollVote('p1', 'o1', 'u1', true);
    expect(error).toMatchObject({ code: '42501' });
  });
});
