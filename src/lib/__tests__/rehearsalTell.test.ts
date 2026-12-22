/**
 * Dec 20 feedback 284 and 285: a date taken off a repeating rehearsal, or a
 * new poll: subs with no account who were not emailed are listed for the
 * admin, never a silent miss. For a date (off, moved, back) the database says
 * who (bw_rehearsal_date_to_tell, migration 291). Made-up band (New York).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = vi.hoisted(() => ({
  requests: [] as Record<string, unknown>[],
  requestsError: null as unknown,
  deputies: [] as { id: string; user_id: string | null }[],
  results: [] as { request_id: string; kind: string; emailed: boolean; created_at: string }[],
  /** bw_rehearsal_date_to_tell: whom the admin writes to about one date. */
  told: [] as Record<string, unknown>[],
  rpcs: [] as { fn: string; args: unknown }[],
  /** bw_poll_subs_to_tell and bw_gig_hidden_from_subs (#743 round 2). */
  pollOff: null as unknown,
  hidden: false,
  /** While set, the reads wait for it (the in-flight case). */
  gate: null as Promise<void> | null,
}));
vi.mock('@/lib/supabase', () => {
  const answer = (table: string) =>
    table === 'rehearsal_polls' ? { data: [{ id: 'poll-1' }], error: null }
      : table === 'deputy_requests' ? { data: db.requestsError ? null : db.requests, error: db.requestsError }
      : table === 'band_deputies' ? { data: db.deputies, error: null }
        : table === 'bands' ? { data: { name: 'The Hudson Line' }, error: null }
          : { data: { title: 'Summer Wedding', for_event_id: 'gig-1' }, error: null };
  return {
    supabase: {
      from: (table: string) => {
        const q: any = new Proxy({}, { get: (_t, p) => (p === 'then' ? (r: (v: unknown) => void) => r(answer(table)) : p === 'maybeSingle' ? async () => answer(table) : () => q) });
        return q;
      },
      rpc: async (fn: string, args: unknown) => {
        db.rpcs.push({ fn, args });
        if (db.gate) await db.gate;
        const data = fn === 'bw_rehearsal_date_to_tell' ? db.told : fn === 'bw_poll_subs_to_tell' ? db.pollOff : fn === 'bw_gig_hidden_from_subs' ? db.hidden : db.results;
        return { data, error: null };
      },
    },
  };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', () => ({ showAppToast: toast }));

import { deletePoll } from '@/lib/services/rehearsalPolls';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { inviteRehearsalSubs } from '@/lib/services/rehearsalSubs';
import { clearRehearsalTellForTests, closeRehearsalTell, currentRehearsalTell, restoreAndTell, tellSubsNotEmailed } from '@/lib/rehearsalTell';

const req = (id: string, event_id: string, deputy_id: string, name: string, status = 'available') => ({ id, event_id, deputy_id, deputy_name: name, token: `tok-${id}`, status });
const result = (request_id: string, emailed: boolean, at: string, kind = 'rehearsal') => ({ request_id, kind, emailed, created_at: at });
const skip = (date = '2027-01-12', whenLabel = 'Tue, Jan 12') => tellSubsNotEmailed({ what: 'skipped', bandId: 'b1', eventId: 'reh-1', date, whenLabel });
/** Lets the reads run: nothing waits for a timer. */
const later = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
const skipped = async () => {
  void skip();
  await later();
};
const restore = (error: Error | null = null) =>
  restoreAndTell({ bandId: 'b1', eventId: 'reh-1', date: '2027-01-12' }, async () => ({ error }));
const names = () => currentRehearsalTell()?.subs.map((s) => s.name) ?? [];
const sam = { request_id: 'r-sam', deputy_id: 'd-sam', name: 'Sam Okafor', token: 'tok-r-sam' };
function row(off: boolean, moved_to: Record<string, string> | null = null) {
  return { request_id: 'r-sam', deputy_id: 'd-sam', name: 'Sam Okafor', token: 'tok-r-sam', off, moved_to };
}
const poll = () => tellSubsNotEmailed({ what: 'poll', bandId: 'b1', eventId: 'reh-1' });

beforeEach(() => {
  Object.assign(db, {
    requests: [req('r-nina', 'reh-1', 'd-nina', 'Nina Alvarez'), req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor'), req('g-sam', 'gig-1', 'd-sam', 'Sam Okafor')],
    requestsError: null,
    deputies: [{ id: 'd-nina', user_id: 'u-nina' }, { id: 'd-sam', user_id: null }],
    results: [],
    told: [row(true)],
    rpcs: [],
    pollOff: null,
    hidden: false,
    gate: null,
  });
  vi.useFakeTimers();
  toast.mockClear();
  clearRehearsalTellForTests();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a date off', () => {
  it('lists who the database says, with the rehearsal’s own link', async () => {
    await skipped();
    expect(db.rpcs).toContainEqual({ fn: 'bw_rehearsal_date_to_tell', args: { p_event_id: 'reh-1', p_date: '2027-01-12' } });
    expect(currentRehearsalTell()).toMatchObject({ what: 'skipped', gigTitle: 'Summer Wedding', whenLabel: 'Tue, Jan 12', subs: [sam] });
  });

  it('nobody to tell: no sheet', async () => {
    db.told = [];
    await skipped();
    expect(currentRehearsalTell()).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it('moved: the message says where to', async () => {
    db.told = [row(true, { day: '2027-01-14', time: '18:30', place: 'Pier Sound, Hoboken' })];
    await tellSubsNotEmailed({ what: 'skipped', bandId: 'b1', eventId: 'reh-1', date: '2027-01-12', whenLabel: 'Tue, Jan 12' });
    expect(currentRehearsalTell()).toMatchObject({ what: 'moved', movedTo: 'Thu, Jan 14 · 6:30 PM · Pier Sound, Hoboken', subs: [sam] });
  });

  it('two changes: one sheet after the other', async () => {
    await skipped();
    void skip('2027-01-19', 'Tue, Jan 19');
    await later();
    expect(currentRehearsalTell()?.whenLabel).toBe('Tue, Jan 12');
    closeRehearsalTell();
    expect(currentRehearsalTell()?.whenLabel).toBe('Tue, Jan 19');
  });
});

describe('a poll: subs not emailed', () => {
  it('no email for Sam: listed; Nina is on BandWith', async () => {
    await poll();
    expect(names()).toEqual(['Sam Okafor']);
    expect(currentRehearsalTell()?.subs[0].token).toBe('tok-r-sam');
  });

  it('emailed (counted on his request for the gig): nothing to do', async () => {
    db.requests = [req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor')];
    db.results = [result('r-sam', true, '2027-01-05T10:00:00Z')];
    await poll();
    expect(names()).toEqual([]);
  });

  it('an older email does not hide a refused one', async () => {
    db.results = [result('r-sam', false, '2027-01-05T11:00:00Z'), result('r-sam', true, '2027-01-05T10:00:00Z')];
    await poll();
    expect(names()).toEqual(['Sam Okafor']);
  });

  it('an email about something else is not this one', async () => {
    db.results = [result('r-sam', true, '2027-01-05T10:00:00Z', 'changed')];
    await poll();
    expect(names()).toEqual(['Sam Okafor']);
  });

  it('who has not answered the gig was not asked the poll (#743 M4)', async () => {
    db.requests = [req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor', 'pending')];
    await poll();
    expect(names()).toEqual([]);
  });

  it('who said no is not told', async () => {
    db.requests = [req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor', 'unavailable')];
    await poll();
    expect(names()).toEqual([]);
  });

  it('the subs cannot be read: said, never silent', async () => {
    db.requestsError = { message: 'Failed to fetch' };
    await poll();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Couldn’t check if the subs were told'), 'error');
  });
});

describe('the sheet of a date off', () => {
  // Closing the app must lose nothing: no 8 s wait for the Undo notice.
  it('opens as soon as the database has said who', async () => {
    await skipped();
    expect(names()).toEqual(['Sam Okafor']);
  });

  it('a restore while the reads are still running: the request is dropped', async () => {
    let release = () => {};
    db.gate = new Promise<void>((r) => (release = r));
    void skip();
    await later();
    const undone = restore();
    await later();
    release();
    await undone;
    await later(20000);
    expect(currentRehearsalTell()).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it('a restore still being saved when the reads end: the sheet waits, then is dropped', async () => {
    let release = () => {};
    db.gate = new Promise<void>((r) => (release = r));
    void skip();
    await later();
    let saved = () => {};
    const undone = restoreAndTell({ bandId: 'b1', eventId: 'reh-1', date: '2027-01-12' },
      () => new Promise<{ error: null }>((r) => (saved = () => r({ error: null }))));
    release();
    await later();
    expect(currentRehearsalTell()).toBeNull();
    saved();
    await undone;
    await later();
    expect(currentRehearsalTell()).toBeNull();
  });

  it('the restore fails: the date is still off, so the sheet still opens', async () => {
    void skip();
    await restore(new Error('nope'));
    await later();
    expect(names()).toEqual(['Sam Okafor']);
  });

  it('another date is not dropped by this restore', async () => {
    void skip('2027-01-19', 'Tue, Jan 19');
    await restore();
    await later();
    expect(currentRehearsalTell()?.whenLabel).toBe('Tue, Jan 19');
  });
});

describe('a date back on (restored later)', () => {
  it('who the database says is listed, with the "on again" message', async () => {
    await skipped();
    closeRehearsalTell();
    db.told = [row(false)];
    db.rpcs = [];
    await restore();
    await later(100);
    expect(db.rpcs).toContainEqual({ fn: 'bw_rehearsal_date_to_tell', args: { p_event_id: 'reh-1', p_date: '2027-01-12' } });
    expect(currentRehearsalTell()).toMatchObject({ what: 'restored', gigTitle: 'Summer Wedding', whenLabel: 'Tue, Jan 12', subs: [sam] });
  });

  it('nobody to tell: no sheet', async () => {
    db.told = [];
    await restore();
    await later(100);
    expect(currentRehearsalTell()).toBeNull();
  });

  it('a "date is off" sheet still waiting its turn is taken back', async () => {
    void skip('2027-01-19', 'Tue, Jan 19');
    await later();
    await skipped();
    db.told = [];
    await restore();
    closeRehearsalTell();
    expect(currentRehearsalTell()).toBeNull();
  });
});

describe('a poll called off, and a private quote gig (#743 round 2)', () => {
  it('R2-4: deleting the poll lists the subs who were emailed about it', async () => {
    db.pollOff = { band_id: 'b1', gig_id: 'gig-1', subs: [sam] };
    void deletePoll('poll-1');
    await later();
    expect(currentRehearsalTell()).toMatchObject({ what: 'poll_off', bandName: 'The Hudson Line' });
    expect(names()).toEqual(['Sam Okafor']);
    expect(db.rpcs).toContainEqual({ fn: 'bw_poll_subs_to_tell', args: { p_poll_id: 'poll-1' } });
  });

  it('R2-10: the poll of a private quote gig lists no sub', async () => {
    db.requests = [req('r-sam', 'reh-1', 'd-sam', 'Sam Okafor')];
    db.hidden = true;
    void poll();
    await later();
    expect(currentRehearsalTell()).toBeNull();
  });
});

// The sheet holds the subs' names and their private links (train 3, with H1 of
// the audit of Dec 22): it leaves with the account it was made for.
describe('the account leaves', () => {
  beforeEach(() => {
    __resetDeviceAccount();
    setDeviceAccount('A');
  });
  afterEach(() => __resetDeviceAccount());

  it('open, or waiting its turn: gone for the next one', async () => {
    await skipped();
    void skip('2027-01-19', 'Tue, Jan 19');
    await later();
    expect(currentRehearsalTell()).not.toBeNull();
    setDeviceAccount(null);
    expect(currentRehearsalTell()).toBeNull();
    setDeviceAccount('B');
    expect(currentRehearsalTell()).toBeNull();
  });

  it.each([
    ['a date off', async () => skip()],
    ['a poll', async () => poll()],
    ['a date back', async () => { db.told = [row(false)]; await restore(); }],
    ['a poll called off', async () => { db.pollOff = { band_id: 'b1', gig_id: 'gig-1', subs: [sam] }; await deletePoll('poll-1'); }],
  ])('%s still being read: it never opens for the next one, nor says anything', async (_what, start) => {
    let open: () => void = () => {};
    db.gate = new Promise((r) => { open = r; });
    void start();
    await later();
    setDeviceAccount('B');
    open();
    await later();
    expect(currentRehearsalTell()).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it('subs asked by the one who left: no links come back to the next one', async () => {
    db.results = [{ ...sam, channel: 'link' }] as never;
    let open: () => void = () => {};
    db.gate = new Promise((r) => { open = r; });
    const asked = inviteRehearsalSubs('reh-1', ['d-sam']);
    setDeviceAccount('B');
    open();
    expect(await asked).toEqual({ data: [], error: null });
    db.gate = null;
    expect((await inviteRehearsalSubs('reh-1', ['d-sam'])).data).toHaveLength(1);
  });
});
