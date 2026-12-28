import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Every call in order: "<table>.<op>" plus the filters, so ordering can be checked. */
const log: string[] = [];
let claimRows: { id: string }[] = [{ id: 'p1' }];
let pollStatus = 'polling';
let invitedIds: string[] = [];
let pollTitle = 'Practice';
let bandRows: { user_id: string; role: string }[] = [];
let adminVotes: { id: string }[] = [];
/** Votes for the winning option (b8 12-20 #286). */
let winVotes: { user_id: string }[] = [];

const query = (table: string) => {
  let op = 'select';
  let payload: any = null;
  const filters: string[] = [];
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => void) => {
          log.push(`${table}.${op}${payload?.status ? `:${payload.status}` : ''}${filters.length ? `[${filters.join(',')}]` : ''}`);
          if (table === 'rehearsal_polls' && op === 'update' && payload?.status === 'confirmed') return res({ data: claimRows, error: null });
          if (table === 'band_members') return res({ data: bandRows, error: null });
          if (table === 'rehearsal_poll_votes' && op === 'select' && filters.includes('eq:option_id:o1')) return res({ data: winVotes, error: null });
          if (table === 'rehearsal_poll_votes' && op === 'select') return res({ data: adminVotes, error: null });
          // A delete reads back what it deleted (no row is a refusal).
          if (table === 'rehearsal_polls' && op === 'delete') return res({ data: [{ id: 'p1' }], error: null });
          return res({ data: [], error: null });
        };
      }
      if (prop === 'single') {
        return async () => {
          log.push(`${table}.single`);
          if (table === 'rehearsal_poll_options') return { data: { id: 'o1', proposed_date: '2026-12-01', start_time: '20:00' }, error: null };
          return { data: { id: 'p1', band_id: 'b1', title: pollTitle, status: pollStatus, invited_user_ids: invitedIds }, error: null };
        };
      }
      return (...args: unknown[]) => {
        if (prop === 'update' || prop === 'insert' || prop === 'delete' || prop === 'upsert') {
          op = String(prop);
          payload = args[0];
        } else if (prop === 'eq' || prop === 'not' || prop === 'is') {
          filters.push(`${String(prop)}:${args.map(String).join(':')}`);
        }
        return q;
      };
    },
  });
  return q;
};

vi.mock('@/lib/supabase', () => ({
  supabase: { from: (t: string) => query(t), rpc: vi.fn() },
  getSafeUser: async () => ({ data: { user: { id: 'admin' } } }),
}));
vi.mock('../supabase', () => ({
  supabase: { from: (t: string) => query(t), rpc: vi.fn() },
  getSafeUser: async () => ({ data: { user: { id: 'admin' } } }),
}));

const createEvent = vi.fn();
vi.mock('../events', () => ({ createEvent: (...a: unknown[]) => createEvent(...a) }));
vi.mock('../bandMemberFees', () => ({ attachMemberFees: async (rows: unknown[]) => rows }));
vi.mock('../songs', () => ({ createSetlist: vi.fn(), deleteSetlist: vi.fn(async () => ({ error: null })) }));
vi.mock('../notifications', () => ({ createBulkNotifications: vi.fn(async () => ({ error: null })) }));

import { finalizePollIntoRehearsal, POLL_CLOSED } from '../rehearsalPolls';

const args = { pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Studio', adminId: 'admin' };

beforeEach(() => {
  log.length = 0;
  claimRows = [{ id: 'p1' }];
  pollStatus = 'polling';
  invitedIds = [];
  pollTitle = 'Practice';
  bandRows = [];
  adminVotes = [];
  winVotes = [];
  createEvent.mockReset();
  createEvent.mockImplementation(async () => {
    log.push('createEvent');
    return { data: { id: 'e1' }, error: null };
  });
});

describe('finalizePollIntoRehearsal (lock in once)', () => {
  it('claims the poll before creating the rehearsal', async () => {
    const { error } = await finalizePollIntoRehearsal(args);
    expect(error).toBeNull();
    const claim = log.findIndex((l) => l.startsWith('rehearsal_polls.update:confirmed'));
    expect(claim).toBeGreaterThan(-1);
    expect(log[claim]).toContain('not:status:in:(confirmed,cancelled)');
    expect(claim).toBeLessThan(log.indexOf('createEvent'));
  });

  it('creates nothing when another admin locked it in first', async () => {
    claimRows = [];
    const { error } = await finalizePollIntoRehearsal(args);
    expect((error as { code?: string }).code).toBe(POLL_CLOSED);
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('creates nothing on a poll that is already confirmed', async () => {
    pollStatus = 'confirmed';
    const { error } = await finalizePollIntoRehearsal(args);
    expect((error as { code?: string }).code).toBe(POLL_CLOSED);
    expect(createEvent).not.toHaveBeenCalled();
    expect(log.some((l) => l.startsWith('rehearsal_polls.update'))).toBe(false);
  });

  it('opens the poll again when the rehearsal cannot be created', async () => {
    createEvent.mockImplementation(async () => ({ data: null, error: new Error('boom') }));
    const { error } = await finalizePollIntoRehearsal(args);
    expect(error?.message).toBe('boom');
    expect(log.some((l) => l.startsWith('rehearsal_polls.update:polling'))).toBe(true);
  });
});

describe('finalizePollIntoRehearsal (its name, walk B5)', () => {
  const made = () => (createEvent.mock.calls[0] as unknown[])[0] as { title: string };
  it('the name given to the poll is the rehearsal\'s', async () => {
    await finalizePollIntoRehearsal(args);
    expect(made().title).toBe('Practice');
  });
  it.each(['Upcoming Rehearsal Availability', 'Rehearsal Availability Poll', 'Rehearsal Proposal', ''])('nobody named it ("%s"): a rehearsal, not a poll', async (title) => {
    pollTitle = title;
    await finalizePollIntoRehearsal(args);
    expect(made().title).toBe('Rehearsal');
  });
});

describe('finalizePollIntoRehearsal (who is on the rehearsal)', () => {
  const lineup = () => ((createEvent.mock.calls[0] as unknown[])[1] as { user_id: string; status: string }[]).map((r) => `${r.user_id}:${r.status}`);

  beforeEach(() => {
    bandRows = [
      { user_id: 'admin', role: 'admin' },
      { user_id: 'm1', role: 'member' },
      { user_id: 'm2', role: 'member' },
    ];
  });

  it('a poll for everyone puts the whole band on it, the admin confirmed', async () => {
    await finalizePollIntoRehearsal(args);
    expect(lineup()).toEqual(['admin:confirmed', 'm1:pending', 'm2:pending']);
  });

  it('an admin who was not invited and did not vote is not put on it', async () => {
    invitedIds = ['m1'];
    await finalizePollIntoRehearsal(args);
    expect(lineup()).toEqual(['m1:pending']);
  });

  it('an invited admin is on it', async () => {
    invitedIds = ['m1', 'admin'];
    await finalizePollIntoRehearsal(args);
    expect(lineup()).toEqual(['admin:confirmed', 'm1:pending']);
  });

  it('who voted for the date picked is going, not asked again (b8 12-20 #286)', async () => {
    winVotes = [{ user_id: 'm1' }];
    await finalizePollIntoRehearsal(args);
    expect(lineup()).toEqual(['admin:confirmed', 'm1:confirmed', 'm2:pending']);
  });

  it('an admin who voted is on it', async () => {
    invitedIds = ['m1'];
    adminVotes = [{ id: 'v1' }];
    await finalizePollIntoRehearsal(args);
    expect(lineup()).toEqual(['admin:confirmed', 'm1:pending']);
  });
});

describe('finalizePollIntoRehearsal (notification)', () => {
  it('the locked-in notification shows a readable date, not the stored one', async () => {
    bandRows = [{ user_id: 'm1', role: 'member' }];
    const { createBulkNotifications } = await import('../notifications');
    await finalizePollIntoRehearsal(args);
    const calls = vi.mocked(createBulkNotifications).mock.calls;
    const rows = calls[calls.length - 1][0] as unknown as { body: string }[];
    // 309: the English clock, as the app says it.
    expect(rows[0].body).toBe('Rehearsal locked in for Tue, Dec 1 at 8 PM (Studio).');
  });

  it('the admin who locked it in is not told (it is pushed now: b8 12-20 #286, review 12-21)', async () => {
    bandRows = [{ user_id: 'admin', role: 'admin' }, { user_id: 'm1', role: 'member' }];
    const { createBulkNotifications } = await import('../notifications');
    await finalizePollIntoRehearsal(args);
    const calls = vi.mocked(createBulkNotifications).mock.calls;
    const rows = calls[calls.length - 1][0] as unknown as { user_id: string }[];
    expect(rows.map((r) => r.user_id)).toEqual(['m1']);
  });
});

// UX review Dec 15: locking in a date gave the rehearsal a made-up place
// ("Band Practice Space") and a filler note ("Scheduled via Band
// Availability Poll").
describe('finalizePollIntoRehearsal (nothing made up)', () => {
  const created = () => (createEvent.mock.calls[0] as unknown[])[0] as { venue_name: string; notes: string | null };

  it('no place given: the rehearsal is TBD, the page asks for it later', async () => {
    await finalizePollIntoRehearsal({ ...args, location: '  ' });
    expect(created().venue_name).toBe('TBD');
  });

  it('no note given: the rehearsal has none', async () => {
    await finalizePollIntoRehearsal(args);
    expect(created().notes ?? null).toBeNull();
  });
});

// b8 12-20 #287: deleting a poll deletes only the poll (its votes go by
// cascade), so the server still sees who voted and tells them.
describe('deletePoll', () => {
  it('deletes only the poll, never its votes first', async () => {
    const { deletePoll } = await import('../rehearsalPolls');
    const { error } = await deletePoll('p1');
    expect(error).toBeNull();
    expect(log.filter((l) => l.includes('.delete'))).toEqual(['rehearsal_polls.delete[eq:id:p1]']);
  });
});

// Dec 20 feedback 272: the notices are written with createBulkNotifications,
// which returns its error: "Rehearsal scheduled and confirmed!" showed with
// nobody told. The rehearsal stays; the result carries the unsent notices.
describe('finalizePollIntoRehearsal (notices not written)', () => {
  it('the rehearsal stays, the unsent notices come back and Send it again writes them', async () => {
    bandRows = [{ user_id: 'm1', role: 'member' }];
    const { createBulkNotifications } = await import('../notifications');
    vi.mocked(createBulkNotifications).mockResolvedValueOnce({ error: new Error('insert failed') });
    const res = (await finalizePollIntoRehearsal(args)) as { data: unknown; error: unknown; unsent?: { retry: () => Promise<boolean> } };
    expect(res.error).toBeNull();
    expect(res.data).toEqual({ id: 'e1' });
    expect(res.unsent).toBeTruthy();
    const before = vi.mocked(createBulkNotifications).mock.calls.length;
    expect(await res.unsent!.retry()).toBe(true);
    expect(vi.mocked(createBulkNotifications).mock.calls.length).toBe(before + 1);
  });
});
