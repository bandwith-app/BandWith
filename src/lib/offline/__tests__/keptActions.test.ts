/**
 * What is done with no signal is kept and sent once (offline, Dec 24, cases 15-19): a new expense, a
 * gig cancelled or deleted, its stage, votes on rehearsal dates. Sent twice it counts once; changed by
 * someone else meanwhile, nothing is written over it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const srv = vi.hoisted(() => ({
  gig: null as Record<string, unknown> | null,
  readError: null as unknown,
  lineup: [] as { user_id: string }[],
  inBand: true,
  fee: 1200 as number | null,
  added: {} as Record<string, Record<string, string>[]>,
  poll: { status: 'polling' } as { status: string } | null,
  ledger: new Map<string, Record<string, unknown>>(),
  full: false,
  stage: { data: null as unknown, revision: 0 },
  agreedTouched: false as boolean | undefined,
  deleted: vi.fn(),
  cancelled: vi.fn(),
  vote: vi.fn(async () => ({ error: null as unknown })),
  none: vi.fn(async () => ({ error: null })),
  clear: vi.fn(async () => ({ error: null })),
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  getSafeUser: async () => ({ data: { user: { id: 'u-1' } } }),
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }) },
    rpc: async () => ({ data: [{ event_id: 'g1', private: { fee: srv.fee } }], error: null }),
    from: (table: string) => ({
      select: () => ['rehearsal_tasks', 'setlists', 'setlist_songs'].includes(table) ? { eq: async () => ({ data: [], error: null }) } : table === 'band_members' ? { eq: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: srv.inBand ? [{ id: 'm1' }] : [], error: null }) }) }) }) } : ({
        eq: () => ['event_gear_kits', 'transactions', 'contracts'].includes(table) ? { gt: async (_c: string, at: string) => ({ data: (srv.added[table] ?? []).filter((r) => r.created_at > at), error: null }) } : table === 'event_members' ? Promise.resolve({ data: srv.lineup, error: null }) : ({ neq: async () => ({ data: [], error: null }), maybeSingle: async () => ({ data: srv.readError ? null : structuredClone(table === 'events' ? srv.gig : srv.poll), error: srv.readError }) }),
      }),
    }),
  },
}));
vi.mock('../storage', async (orig) => {
  const real = await orig<typeof import('../storage')>();
  // A full device: nothing longer than before fits.
  return { ...real, setOfflineItem: (k: string, v: unknown, ...a: []) => (srv.full && JSON.stringify(v).includes('"sent":true') ? Promise.resolve(false) : real.setOfflineItem(k, v, ...a)) };
});
vi.mock('@/lib/services/eventDelete', () => ({ EventNotDeleted: class extends Error {}, deleteBandEvent: async (p: unknown) => { srv.deleted(p); srv.gig = null; } }));
vi.mock('@/lib/services/gigStatus', () => ({
  changeGigStatus: async () => {
    srv.cancelled();
    srv.gig = { ...srv.gig, status: 'cancelled' };
    return 'done';
  },
}));
vi.mock('@/lib/services/rehearsalPolls', () => ({ setPollVote: srv.vote, markPollUnavailable: srv.none, clearPollUnavailable: srv.clear }));
vi.mock('@/lib/services/transactions', () => ({
  addGigExpense: async (row: { id: string }) => {
    if (srv.ledger.has(row.id)) return { error: null, already: true };
    srv.ledger.set(row.id, row);
    return { error: null };
  },
  correctSentExpense: async (row: { id: string }, earlier: object[], seen?: { amount?: number }) => {
    const now = srv.ledger.get(row.id)! as { amount?: number };
    if (!(seen && seen.amount === now.amount) && !earlier.some((v) => JSON.stringify(v) === JSON.stringify(now))) return { error: null, changed: { title: 'Parking', currency: 'USD', ...now } };
    srv.ledger.set(row.id, row);
    return { error: null };
  },
  updateTransaction: async (id: string, values: object) => {
    srv.ledger.set(id, { ...srv.ledger.get(id), ...values });
    return { error: null };
  },
}));
vi.mock('@/lib/services/eventStage', () => ({
  saveEventStageChecked: async (_e: string, _b: string, next: unknown, expected: number | null, agreedTouched?: boolean) => {
    srv.agreedTouched = agreedTouched;
    if ((expected ?? 0) !== srv.stage.revision) return { status: 'conflict', theirs: srv.stage.data, revision: srv.stage.revision };
    srv.stage = { data: next, revision: srv.stage.revision + 1 };
    return { status: 'saved', revision: srv.stage.revision };
  },
}));

import { replayDelete, replayKeptAction, refusedAction, setGigOffTeller, actionKey, CHANGED_SINCE } from '../keptActionReplay';
import { readRefusedLiveOps } from '@/lib/liveOutbox';
import { dropAction, putBackByHand, sendActionAgain, sendOrKeep, takeBack, undoGigOff, undoSettled, waitingAction, lineupForOff, openedForOff } from '../keptActions';
import { enqueueMutation, getPendingMutations, setOfflineQueueUser, processSyncQueue } from '../syncQueue';
import * as events from '@/lib/services/events';
import { reportNetworkStatus } from '../networkState';
import { EMPTY_STAGE } from '@/lib/stagePlot';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const GIG = { id: 'g1', status: 'confirmed', title: 'Rooftop, Hoboken', event_date: '2026-12-31', start_time: '20:00', venue_name: 'Pier A', venue_address: null, end_time: null, load_in_time: null, soundcheck_time: null, notes: null };
const opened = { title: 'Rooftop, Hoboken', event_date: '2026-12-31', start_time: '20:00', venue_name: 'Pier A' };
const no = { code: '42501', message: 'permission denied' };
const lost = { message: 'TypeError: Failed to fetch', code: '' };

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
  reportNetworkStatus(true);
  srv.gig = { ...GIG };
  srv.readError = null;
  srv.lineup = [{ user_id: 'u-1' }];
  srv.inBand = true;
  srv.fee = 1200;
  srv.added = {};
  srv.full = false;
  srv.poll = { status: 'polling' };
  srv.ledger.clear();
  srv.stage = { data: null, revision: 0 };
  vi.clearAllMocks();
});

describe('sent now, or kept', () => {
  const p = { eventId: 'g1', row: { id: 'x1', amount: 40 }, words: 'Parking: $40' };
  it('sent: nothing is kept', async () => {
    expect(await sendOrKeep('add_expense', p, async () => 'ok')).toEqual({ sent: 'ok' });
    expect(await getPendingMutations()).toEqual([]);
  });
  it('refused by the server: said, never taken as sent, never kept', async () => {
    await expect(sendOrKeep('add_expense', p, async () => { throw no; })).rejects.toBe(no);
    expect(await getPendingMutations()).toEqual([]);
  });
  it('no signal, or a request that is lost: kept', async () => {
    reportNetworkStatus(false);
    const send = vi.fn();
    expect(await sendOrKeep('add_expense', p, send)).toEqual({ kept: true });
    expect(send).not.toHaveBeenCalled();
    await dropAction('add_expense', p);
    reportNetworkStatus(true);
    expect(await sendOrKeep('add_expense', p, async () => { throw lost; })).toEqual({ kept: true });
    expect(await waitingAction('add_expense', p)).toMatchObject(p);
  });
  it('no answer in four seconds: kept', async () => {
    vi.useFakeTimers();
    const out = sendOrKeep('add_expense', p, () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(4100);
    vi.useRealTimers();
    expect(await out).toEqual({ kept: true });
  });
  it('the same thing again while it waits: one entry, with the newer values, never sent around it', async () => {
    await enqueueMutation('add_expense', p, undefined, { owner: 'u-1' });
    const send = vi.fn();
    expect(await sendOrKeep('add_expense', { ...p, row: { id: 'x1', amount: 45 }, edited: true }, send)).toEqual({ kept: true });
    expect(send).not.toHaveBeenCalled();
    const queue = await getPendingMutations();
    expect(queue.filter((m) => m.type === 'add_expense').map((m) => m.payload.row.amount)).toEqual([45]);
  });
  it('corrected here and by another admin too: "Not saved" asks, and "Use mine" goes over theirs', async () => {
    const row = { id: 'x7', amount: 40 };
    srv.ledger.set('x7', { ...row, amount: 60 });
    reportNetworkStatus(false);
    await sendOrKeep('add_expense', { eventId: 'g1', row, words: 'Parking: $40' }, vi.fn());
    await sendOrKeep('add_expense', { eventId: 'g1', row: { ...row, amount: 45 }, words: 'Parking: $45', edited: true }, vi.fn());
    reportNetworkStatus(true);
    const out = await processSyncQueue(undefined, { force: true });
    expect(out.droppedMutations[0]).toMatchObject({ changed: 'since', kept: true });
    expect(srv.ledger.get('x7')).toMatchObject({ amount: 60 });
    const [op] = readRefusedLiveOps('u-1');
    expect(op).toMatchObject({ what: 'expense', reason: 'changed', theirs: { words: 'Parking: $60' } });
    await sendActionAgain('u-1', op);
    await processSyncQueue(undefined, { force: true });
    expect(srv.ledger.get('x7')).toMatchObject({ amount: 45 });
    expect(readRefusedLiveOps('u-1')).toEqual([]);
  });
  it('corrected many times while it waits: the first version stays known, and what was chosen over theirs too', async () => {
    const row = { id: 'x8', amount: 40 };
    reportNetworkStatus(false);
    await sendOrKeep('add_expense', { eventId: 'g1', row, words: 'Parking: $40', seen: { id: 'x8', amount: 60 } }, vi.fn());
    for (let i = 0; i < 12; i++) await sendOrKeep('add_expense', { eventId: 'g1', row: { ...row, amount: 45, title: `v${i}` }, words: 'Parking: $45', edited: true }, vi.fn());
    const [m] = (await getPendingMutations()).filter((q) => q.payload?.row?.id === 'x8');
    expect(m.payload.mine).toHaveLength(10);
    expect(m.payload).toMatchObject({ mine: [{ amount: 40 }, ...Array(9).fill({ amount: 45 })], seen: { amount: 60 } });
    reportNetworkStatus(true);
  });
  it('two gigs, two expenses: each its own', () => {
    expect(actionKey('cancel_gig', { eventId: 'a' })).not.toBe(actionKey('cancel_gig', { eventId: 'b' }));
    expect(actionKey('update_event', { eventId: 'a' })).toBeNull();
  });
  it('my own edits that still wait are not somebody else’s change', async () => {
    await enqueueMutation('update_event', { eventId: 'g1', updates: { venue_name: 'Pier B' } }, undefined, { owner: 'u-1' });
    const seen = await openedForOff('g1', opened);
    expect(seen).toMatchObject({ event_date: '2026-12-31', venue_name: 'Pier B' });
    // Sent before it: the gig is as I left it.
    srv.gig = { ...GIG, venue_name: 'Pier B' };
    expect(await replayKeptAction('cancel_gig', { eventId: 'g1', opened: seen })).toEqual({ ok: true });
  });
  it('my own edit refused because somebody moved the gig too: neither deleted nor cancelled', async () => {
    await enqueueMutation('update_event', { eventId: 'g1', updates: { event_date: '2027-01-01' } }, undefined, { owner: 'u-1' });
    const seen = await openedForOff('g1', opened);
    srv.gig = { ...GIG, event_date: '2027-01-08' };
    await expect(replayDelete({ eventId: 'g1', opened: seen, asSeen: true })).rejects.toMatchObject({ code: CHANGED_SINCE });
    await expect(replayKeptAction('cancel_gig', { eventId: 'g1', opened: seen })).rejects.toMatchObject({ code: CHANGED_SINCE });
    expect(srv.deleted).not.toHaveBeenCalled();
  });
  it('opened from its live pack: what the pack doesn’t have is not somebody else’s change', async () => {
    const blank = { ...opened, notes: null, dress_code: null };
    const seen = await openedForOff('g1', blank, true);
    expect(seen).toEqual(opened);
    expect(await openedForOff('g1', blank)).toHaveProperty('notes');
    srv.gig = { ...GIG, notes: 'Park behind', dress_code: 'Black tie' };
    expect(await replayDelete({ eventId: 'g1', opened: seen, asSeen: true })).toEqual({ ok: true });
    // The pack never has the fee: a gig with a price is asked about.
    srv.gig = { ...GIG };
    const priced = await openedForOff('g1', { ...blank, fee: null }, true);
    await expect(replayDelete({ eventId: 'g1', opened: priced, asSeen: true })).rejects.toMatchObject({ code: CHANGED_SINCE });
  });
  it('a fee of mine that waits is not compared, who I add is not somebody else', async () => {
    await enqueueMutation('update_event', { eventId: 'g1', updates: { fee: 1500 }, extras: { lineup: [{ user_id: 'u-2', fee: 100 }], lineupBase: ['u-1'] } }, undefined, { owner: 'u-1' });
    expect(await openedForOff('g1', { ...opened, fee: 1200 })).not.toHaveProperty('fee');
    expect(await lineupForOff('g1', ['u-1'])).toEqual(['u-1', 'u-2']);
    expect(await lineupForOff('g1', undefined)).toBeUndefined();
  });
});

describe('sent later', () => {
  it('a gig deleted: once, and a second send finds it gone', async () => {
    const p = { eventId: 'g1', opened, asSeen: true as const };
    expect(await replayDelete(p)).toEqual({ ok: true });
    expect(await replayDelete(p)).toEqual({ ok: true });
    expect(srv.deleted).toHaveBeenCalledTimes(1);
  });
  it('moved by someone else since: neither deleted nor cancelled, asked again', async () => {
    srv.gig = { ...GIG, event_date: '2027-01-02' };
    await expect(replayDelete({ eventId: 'g1', opened, asSeen: true })).rejects.toMatchObject({ code: CHANGED_SINCE, refused: true });
    await expect(replayKeptAction('cancel_gig', { eventId: 'g1', opened })).rejects.toMatchObject({ code: CHANGED_SINCE });
    expect(srv.deleted).not.toHaveBeenCalled();
    expect(srv.cancelled).not.toHaveBeenCalled();
  });
  it('booked, priced or staffed by someone else since: not deleted, asked again', async () => {
    const draft = { eventId: 'g1', opened: { ...opened, fee: 1200 }, status: 'DRAFT', lineup: ['u-1'], asSeen: true as const };
    const since = { code: CHANGED_SINCE, refused: true };
    // A draft booked, or a cancelled gig put back on.
    await expect(replayDelete(draft)).rejects.toMatchObject(since);
    const gig = { ...draft, status: 'CONFIRMED' };
    srv.fee = 1500;
    await expect(replayDelete(gig)).rejects.toMatchObject(since);
    srv.fee = 1200;
    srv.lineup = [{ user_id: 'u-1' }, { user_id: 'u-2' }];
    await expect(replayDelete(gig)).rejects.toMatchObject(since);
    srv.lineup = [];
    srv.gig = { ...GIG, dress_code: 'Black tie' };
    await expect(replayDelete({ ...gig, opened: { ...gig.opened, dress_code: '' } })).rejects.toMatchObject(since);
    srv.gig = { ...GIG };
    expect(srv.deleted).not.toHaveBeenCalled();
    // "Delete anyway".
    const { opened: _seen, ...again } = draft;
    expect(await replayDelete(again)).toEqual({ ok: true });
  });
  it('as it was seen, or cancelled meanwhile: deleted', async () => {
    srv.gig = { ...GIG, status: 'cancelled' };
    expect(await replayDelete({ eventId: 'g1', opened: { ...opened, fee: 1200 }, status: 'CONFIRMED', lineup: ['u-1', 'u-9'], asSeen: true })).toEqual({ ok: true });
  });
  it('decided again ("Delete anyway" sends no opened): done', async () => {
    srv.gig = { ...GIG, event_date: '2027-01-02' };
    expect(await replayDelete({ eventId: 'g1', asSeen: true })).toEqual({ ok: true });
  });

  // Review of Dec 26: none of these moves the gig's own row, and they went with it without a word.
  const AT = '2026-12-26T10:00:00.000Z';
  const LATER = '2026-12-26T18:00:00.000Z';
  it.each([
    ['a kit', () => (srv.added.event_gear_kits = [{ assigned_by: 'u-2', created_at: LATER }])],
    ['an expense', () => (srv.added.transactions = [{ created_by: 'u-2', created_at: LATER }])],
    ['a contract', () => (srv.added.contracts = [{ created_by: 'u-2', created_at: LATER }])],
    ['a setlist', () => (srv.gig = { ...GIG, setlist_id: 'sl2' })],
  ] as [string, () => unknown][])('somebody else adds %s after it is deleted here: asked again, then deleted', async (_, meanwhile) => {
    setDeviceAccount('u-1');
    const p = { eventId: 'g1', opened, asSeen: true as const, at: AT, setlistId: null };
    meanwhile();
    await expect(replayDelete(p)).rejects.toMatchObject({ code: CHANGED_SINCE, refused: true });
    expect(srv.deleted).not.toHaveBeenCalled();
    expect(await replayDelete({ ...p, opened: undefined })).toEqual({ ok: true });
  });

  it('what I added myself, or was there before, is no reason to ask', async () => {
    setDeviceAccount('u-1');
    srv.gig = { ...GIG, setlist_id: 'sl1' };
    srv.added = { transactions: [{ created_by: 'u-1', created_at: LATER }, { created_by: 'u-2', created_at: '2026-12-20T10:00:00.000Z' }] };
    expect(await replayDelete({ eventId: 'g1', opened, asSeen: true, at: AT, setlistId: 'sl1' })).toEqual({ ok: true });
  });
  it('a gig cancelled: once; already cancelled by another admin, nobody is told twice', async () => {
    expect(await replayKeptAction('cancel_gig', { eventId: 'g1', opened })).toEqual({ ok: true });
    expect(await replayKeptAction('cancel_gig', { eventId: 'g1', opened })).toEqual({ ok: true });
    expect(srv.cancelled).toHaveBeenCalledTimes(1);
  });
  it('the gig can’t be read: nothing is decided, it is tried again', async () => {
    srv.readError = lost;
    await expect(replayDelete({ eventId: 'g1', opened, asSeen: true })).rejects.toBe(lost);
    expect(srv.deleted).not.toHaveBeenCalled();
  });
  it('an expense sent twice is one; corrected meanwhile, the last value stays', async () => {
    const row = { id: 'x1', amount: 40 };
    await replayKeptAction('add_expense', { eventId: 'g1', row, words: '' });
    await replayKeptAction('add_expense', { eventId: 'g1', row: { ...row, amount: 45 }, words: '', edited: true, mine: [row] });
    expect([...srv.ledger.values()].map((x) => x.amount)).toEqual([45]);
  });
  it('an expense of a gig made with no signal goes on that gig, by the id it has now', async () => {
    await replayKeptAction('add_expense', { eventId: 'g1', row: { id: 'x9', event_id: 'offline_1', amount: 40 } });
    expect(srv.ledger.get('x9')).toMatchObject({ event_id: 'g1' });
  });
  it('votes: each one as it was left; a closed vote refuses them', async () => {
    const p = { pollId: 'p1', userId: 'u-1', overlay: { votes: { a: true, b: false } } };
    expect(await replayKeptAction('poll_vote', p)).toEqual({ ok: true });
    expect(srv.vote.mock.calls).toEqual([['p1', 'a', 'u-1', true], ['p1', 'b', 'u-1', false]]);
    srv.poll = { status: 'confirmed' };
    expect(await replayKeptAction('poll_vote', p)).toMatchObject({ ok: false, refused: true });
    expect(srv.vote).toHaveBeenCalledTimes(2);
  });
  describe('the stage', () => {
    const base = { ...EMPTY_STAGE };
    const mine = { ...base, mixer: 'XR18' };
    const p = { eventId: 'g1', bandId: 'b1', next: mine, expected: 0, from: base };
    it('saved; sent again after a lost answer, it finds its own', async () => {
      expect(await replayKeptAction('save_stage', p)).toEqual({ ok: true });
      expect(await replayKeptAction('save_stage', p)).toEqual({ ok: true });
      expect(srv.stage.revision).toBe(1);
    });
    it('someone else changed it: theirs stays, asked again', async () => {
      srv.stage = { data: { ...base, mixer: 'X32' }, revision: 1 };
      expect(await replayKeptAction('save_stage', p)).toMatchObject({ ok: false, refused: true, error: { code: CHANGED_SINCE } });
      expect(srv.stage.data).toMatchObject({ mixer: 'X32' });
    });
    it('my change landed, then put back before its answer: the put-back one goes in', async () => {
      srv.stage = { data: mine, revision: 1 };
      expect(await replayKeptAction('save_stage', { ...p, next: base, mine: [mine] })).toEqual({ ok: true });
      expect(srv.stage.data).toMatchObject({ mixer: base.mixer });
    });
    it('"the venue agreed" ticked, landed, then taken off: it goes off there too', async () => {
      const ticked = { ...base, venueAgreed: true };
      srv.stage = { data: ticked, revision: 1 };
      await replayKeptAction('save_stage', { ...p, next: { ...base, venueAgreed: false }, from: { ...base, venueAgreed: false }, mine: [ticked] });
      expect(srv.agreedTouched).toBe(true);
    });
    it('the same, with somebody else’s change on top: asked, never taken as done', async () => {
      srv.stage = { data: { ...mine, bandBrings: ['PA'] }, revision: 2 };
      expect(await replayKeptAction('save_stage', { ...p, next: base, mine: [mine] })).toMatchObject({ ok: false, refused: true });
    });
    it('over an earlier version of mine that did land: the newer one goes in', async () => {
      srv.stage = { data: mine, revision: 1 };
      expect(await replayKeptAction('save_stage', { ...p, next: { ...base, mixer: 'X32' }, mine: [mine] })).toEqual({ ok: true });
      expect(srv.stage.data).toMatchObject({ mixer: 'X32' });
    });
  });
  it('not sent, it is named in "Not saved" with its gig', () => {
    expect(refusedAction({ id: 'm1', type: 'delete_event', payload: { eventId: 'g1' } }, () => 'Rooftop, Hoboken')).toMatchObject({ kind: 'action', what: 'delete', title: 'Rooftop, Hoboken' });
    expect(refusedAction({ id: 'm2', type: 'poll_vote', payload: {} }, () => undefined)).toBeNull();
  });
});

/** The review of part 3: a first send still on its way, or done with its answer lost. */
describe('a send with no answer yet', () => {
  const cancel = { eventId: 'g1', opened };
  /** Kept after 4 s, its first request still going; `land` answers it. */
  async function slow(late?: () => void) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let land!: () => void;
    const out = sendOrKeep('cancel_gig', cancel, () => new Promise<void>((r) => { land = () => { srv.gig = { ...srv.gig, status: 'cancelled' }; r(); }; }), 'u-1', { late });
    await vi.advanceTimersByTimeAsync(4100);
    vi.useRealTimers();
    expect(await out).toEqual({ kept: true });
    return land;
  }
  it('Undo waits for it: it landed, so it is never told as undone', async () => {
    const land = await slow();
    const undone = undoGigOff('cancel_gig', 'g1');
    setTimeout(land, 30);
    expect(await undone).toBe('off');
  });
  it('never sent: Undo is only here, the server isn’t asked', async () => {
    reportNetworkStatus(false);
    await sendOrKeep('cancel_gig', cancel, vi.fn());
    srv.readError = lost;
    expect(await undoGigOff('cancel_gig', 'g1')).toBe('back');
    expect(await getPendingMutations()).toEqual([]);
  });
  it('sent once, the server out of reach now: it can’t be told, and says so', async () => {
    await sendOrKeep('cancel_gig', cancel, async () => { throw lost; });
    srv.readError = lost;
    expect(await undoGigOff('cancel_gig', 'g1')).toBeNull();
    // Then it answers: the Undo is finished by itself.
    const later = undoSettled('cancel_gig', 'g1', 5);
    setTimeout(() => { srv.readError = null; }, 20);
    expect(await later).toBe('back');
    // Cancelled or deleted by somebody else meanwhile: said, never written over.
    srv.gig = { ...GIG, status: 'cancelled' };
    expect(await undoSettled('cancel_gig', 'g1', 5)).toBe('off');
    srv.gig = null;
    expect(await undoSettled('cancel_gig', 'g1', 5)).toBe('gone');
    expect(srv.cancelled).not.toHaveBeenCalled();
  });
  it.each(['cancelled again', 'put back by hand'])('%s while an Undo still asks: the later choice stands, the Undo is over', async (what) => {
    srv.readError = lost;
    await undoGigOff('cancel_gig', 'g1');
    const later = undoSettled('cancel_gig', 'g1', 20);
    await new Promise((r) => setTimeout(r, 5));
    if (what === 'cancelled again') await sendOrKeep('cancel_gig', cancel, async () => { srv.gig = { ...GIG, status: 'cancelled' }; }, 'u-1');
    else putBackByHand('g1');
    srv.readError = null;
    expect(await later).toBeNull();
  });
  it('answered late: what waited is done, and what goes with it is asked once', async () => {
    const late = vi.fn();
    const land = await slow(late);
    land();
    await vi.waitFor(async () => expect(await getPendingMutations()).toEqual([]));
    expect(late).toHaveBeenCalledTimes(1);
  });
  it('the queue waits for it, and doesn’t send a second one across it', async () => {
    const land = await slow();
    const pass = processSyncQueue(undefined, { force: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(srv.cancelled).not.toHaveBeenCalled();
    land();
    await pass;
    expect(srv.cancelled).not.toHaveBeenCalled();
    expect(await getPendingMutations()).toEqual([]);
  });
  it('Undo gave up on it, then it landed: the booked subs are asked about all the same', async () => {
    const late = vi.fn();
    const land = await slow(late);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const undone = undoGigOff('cancel_gig', 'g1');
    await vi.advanceTimersByTimeAsync(6100);
    vi.useRealTimers();
    expect(await undone).toBeNull();
    land();
    await vi.waitFor(() => expect(late).toHaveBeenCalledTimes(1));
  });
  it('refused late (a stage somebody else changed): it stays to be sent, never thrown away', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let answer!: (v: { status: string }) => void;
    const p = { eventId: 'g1', bandId: 'b1', next: EMPTY_STAGE, expected: 0, from: EMPTY_STAGE };
    const out = sendOrKeep('save_stage', p, () => new Promise<{ status: string }>((r) => { answer = r; }), 'u-1', { landed: (v) => v.status === 'saved' });
    await vi.advanceTimersByTimeAsync(4100);
    vi.useRealTimers();
    await out;
    answer({ status: 'conflict' });
    await new Promise((r) => setTimeout(r, 30));
    expect(await waitingAction('save_stage', { eventId: 'g1' })).toMatchObject({ eventId: 'g1' });
  });
  it('sent by the queue with no clear answer: it is still known as sent, so Undo asks the server', async () => {
    await enqueueMutation('cancel_gig', cancel, undefined, { owner: 'u-1' });
    srv.readError = { code: '57014', message: 'canceling statement due to statement timeout' };
    await processSyncQueue(undefined, { force: true });
    expect(await waitingAction('cancel_gig', { eventId: 'g1' })).toMatchObject({ sent: true });
  });
  it('the device is full: it goes all the same, and an Undo meanwhile knows it went', async () => {
    await enqueueMutation('cancel_gig', cancel, undefined, { owner: 'u-1' });
    srv.full = true;
    let undone: ReturnType<typeof takeBack> | undefined;
    srv.cancelled.mockImplementationOnce(() => { undone = takeBack('cancel_gig', { eventId: 'g1' }); });
    await processSyncQueue(undefined, { force: true });
    expect(srv.cancelled).toHaveBeenCalledTimes(1);
    expect((await undone)?.was).toBe('sent');
  });
  it('the device is full and the answer is lost: found done at the next try, the booked subs are asked about', async () => {
    const late = vi.fn();
    setGigOffTeller(null, late);
    await enqueueMutation('cancel_gig', { ...cancel, subs: { eventId: 'g1' } }, undefined, { owner: 'u-1' });
    srv.full = true;
    srv.readError = lost;
    await processSyncQueue(undefined, { force: true });
    srv.readError = null;
    srv.gig = { ...GIG, status: 'cancelled' };
    await processSyncQueue(undefined, { force: true });
    expect(late).toHaveBeenCalledTimes(1);
    setGigOffTeller(null);
  });
  it.each(['cancel_gig', 'delete_event'] as const)('%s on a gig made here, Undo while its create has just gone: it stays on', async (type) => {
    const temp = `offline_ev_${type}`;
    const off = type === 'cancel_gig' ? { eventId: temp, opened: {} } : { eventId: temp, asSeen: true, personalOf: 'u-1', opened: {} };
    const gone = vi.spyOn(events, 'deletePersonalGig').mockImplementation(async () => { srv.gig = null; return { error: null } as never; });
    const made = vi.spyOn(events, 'createPersonalGig').mockImplementation(async () => {
      await enqueueMutation(type, off, undefined, { owner: 'u-1' });
      return { data: { id: 'g1' }, error: null } as never;
    });
    await enqueueMutation('create_event', { isPersonalGig: true, personalGigInput: { userId: 'u-1', title: 'x' }, eventData: { title: 'x' } }, temp, { owner: 'u-1' });
    await enqueueMutation('poll_vote', { pollId: 'p1', userId: 'u-1', overlay: { votes: { o1: true } } }, undefined, { owner: 'u-1' });
    let undone: unknown;
    srv.vote.mockImplementationOnce(async () => { undone = await undoGigOff(type, temp); return { error: null }; });
    await processSyncQueue(undefined, { force: true });
    await processSyncQueue(undefined, { force: true });
    expect(undone).toBe('back');
    expect(srv.gig?.status).toBe('confirmed');
    gone.mockRestore();
    made.mockRestore();
  });
  it('sent for the first time, off already by another admin: not taken as mine', async () => {
    const late = vi.fn();
    setGigOffTeller(null, late);
    srv.gig = { ...GIG, status: 'cancelled' };
    await enqueueMutation('cancel_gig', { ...cancel, subs: { eventId: 'g1' } }, undefined, { owner: 'u-1' });
    await processSyncQueue(undefined, { force: true });
    expect(await getPendingMutations()).toEqual([]);
    expect(late).not.toHaveBeenCalled();
    setGigOffTeller(null);
  });
  it('a gig made here and deleted with it, sent or not: too late, with no question to the server', async () => {
    srv.readError = lost;
    expect(await undoGigOff('delete_event', 'offline_ev_9')).toBe('off');
  });
  it('its answer lost for good: found done, the booked subs are still asked about', async () => {
    const late = vi.fn();
    setGigOffTeller(null, late);
    srv.gig = { ...GIG, status: 'cancelled' };
    await replayKeptAction('cancel_gig', { ...cancel, subs: { eventId: 'g1' }, sent: true });
    expect(late).toHaveBeenCalledWith({ eventId: 'g1' }, false);
    setGigOffTeller(null);
  });
  it('taken back: what it was is given', async () => {
    await enqueueMutation('add_expense', { eventId: 'g1', row: { id: 'x9' }, words: '', sent: true }, undefined, { owner: 'u-1' });
    expect(await takeBack('add_expense', { row: { id: 'x9' } } as never)).toMatchObject({ was: 'sent', payload: { row: { id: 'x9' } } });
  });
});

describe('the gig can’t be seen any more', () => {
  const seen = { ...opened, band_id: 'b1' };
  const send = (type: 'cancel_gig' | 'delete_event', p: object) =>
    type === 'cancel_gig' ? replayKeptAction('cancel_gig', { eventId: 'g1', ...p }) : replayDelete({ asSeen: true, eventId: 'g1', ...p });
  beforeEach(() => {
    setDeviceAccount('u-1');
    srv.gig = null;
  });
  afterEach(() => __resetDeviceAccount());
  it.each(['cancel_gig', 'delete_event'] as const)('%s: gone from a band I am in is done', async (type) => {
    expect(await send(type, { opened: seen })).toEqual({ ok: true });
  });
  it.each(['cancel_gig', 'delete_event'] as const)('%s: taken out of the band meanwhile, it was not done: refused, never said as sent', async (type) => {
    srv.inBand = false;
    await expect(send(type, { opened: seen })).rejects.toMatchObject({ refused: true });
    // "Cancel anyway" from "Not saved": the same.
    await expect(send(type, { bandId: 'b1' })).rejects.toMatchObject({ refused: true });
  });
  it('the band goes with the gig as it was seen, also when it is asked again', async () => {
    expect(await openedForOff('g1', seen)).toMatchObject({ band_id: 'b1' });
    const mutation = { type: 'cancel_gig', payload: { eventId: 'g1', opened: seen } };
    await sendActionAgain('u-1', { kind: 'action', what: 'cancel', eventId: 'g1', title: 'x', entry: 'e1', mutation } as never);
    expect((await waitingAction('cancel_gig', { eventId: 'g1' }))?.bandId).toBe('b1');
  });
});
