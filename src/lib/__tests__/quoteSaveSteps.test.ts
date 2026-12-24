/**
 * 12-20 #160: "Quote Q-2026-0004 saved" was said when the date hold or its
 * lineup had been refused. Now the message names what is missing, and Try
 * again redoes only that step.
 *
 * The steps run over a small in-memory database, so each case is what is on the calendar in the end.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

type Row = Record<string, any>;
const offline = () => ({ data: null, error: new Error('Failed to fetch') });
const db = vi.hoisted(() => ({
  events: [] as Record<string, any>[],
  quotes: [] as Record<string, any>[],
  event_members: [] as Record<string, any>[],
  rehearsal_tasks: [] as Record<string, any>[],
  /** Answers a request instead of the database: `lost` after it was done, `refused` before. By "table.verb", once each. */
  fail: [] as { on: string; how: 'lost' | 'refused' }[],
  /** How long each request takes to answer; null: it never does. */
  slow: 0 as number | null,
  clock: 0,
}));
/** How the next inserts of a gig answer (each once): default done and answered. */
const inserts = vi.hoisted(() => [] as ((done: () => unknown) => Promise<unknown>)[]);
const saveEventLineup = vi.fn();

vi.mock('@/lib/supabase', () => {
  const from = (table: 'events' | 'quotes' | 'event_members' | 'rehearsal_tasks') => {
    let verb = 'select';
    let patch: Record<string, any> = {};
    const where: ((r: Record<string, any>) => boolean)[] = [];
    let one = false;
    const run = () => {
      const i = db.fail.findIndex((f) => f.on === `${table}.${verb}`);
      const how = i >= 0 ? db.fail.splice(i, 1)[0].how : null;
      if (how === 'refused') return { data: null, error: { message: 'Failed to fetch' } };
      const hit = db[table].filter((r) => where.every((w) => w(r)));
      if (verb === 'update') hit.forEach((r) => Object.assign(r, patch));
      if (verb === 'delete') db[table] = db[table].filter((r) => !hit.includes(r));
      if (how === 'lost') return { data: null, error: { message: 'Failed to fetch' } };
      const data = hit.map((r) => ({ ...r }));
      return { data: one ? data[0] ?? null : data, error: null };
    };
    const chain: any = {
      select: () => chain,
      update: (v: Record<string, any>) => ((verb = 'update'), (patch = v), chain),
      delete: () => ((verb = 'delete'), chain),
      eq: (c: string, v: unknown) => (where.push((r) => r[c] === v), chain),
      is: (c: string, v: unknown) => (where.push((r) => (r[c] ?? null) === v), chain),
      limit: () => chain,
      maybeSingle: () => ((one = true), chain),
      then: (res: (v: unknown) => void, rej: (e: unknown) => void) => (db.slow === null ? new Promise(() => {}) : db.slow ? new Promise((r) => setTimeout(r, db.slow!)) : Promise.resolve()).then(run).then(res, rej),
    };
    return chain;
  };
  return { supabase: { from } };
});
vi.mock('@/lib/services/events', () => ({
  createEvent: async (e: Record<string, any>) => {
    const done = () => {
      const at = `t${++db.clock}`;
      db.events.push({ setlist_id: null, created_by: 'me', ...e, created_at: at, updated_at: at });
      return { data: { id: e.id }, error: null };
    };
    return (inserts.shift() ?? (async (d) => d()))(done);
  },
}));
vi.mock('@/lib/services/eventMemberMoney', () => ({ saveEventLineup: (id: string, rows: unknown) => saveEventLineup(id, rows) }));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { holdNewQuoteDate, holdSavedQuote, retryQuoteHold, savedQuoteMessage, sweepHolds, type NewQuoteHold } from '../quoteSaveSteps';
import { clearQuoteHoldFailed, holdTries, keepHoldTry, lineupOwed, markQuoteHoldFailed, quoteHoldFailed } from '../quoteHoldFailed';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? `{${n}}`));
const gala = (day = '2027-02-14') => ({ band_id: 'b1', title: 'Year-End Gala', status: 'tentative', event_date: day });
const lineup = [{ user_id: 'u2', status: 'pending' }] as any;
const hold = { event: gala(), lineup };
const days = () => db.events.map((e) => e.event_date);

/** The insert of a gig: done with its reply lost, refused, or answered only when told to. */
const lostReply = async (done: () => unknown) => (done(), offline());
const refused = async () => ({ data: null, error: { code: 'PGRST000', message: 'Could not connect with the database' } });
const late = () => {
  let answer!: (how: 'lands' | 'never') => void;
  const when = new Promise<'lands' | 'never'>((r) => (answer = r));
  inserts.push(async (done) => ((await when) === 'lands' ? done() : offline()));
  return answer;
};

const save = (day?: string, who = lineup) => holdNewQuoteDate(gala(day), who, 40);
const held = (r: NewQuoteHold) => {
  if (r.offline) throw new Error('offline');
  return r;
};
/** The quote's own save, then the end of the whole save. */
const quoteSaved = async (r: NewQuoteHold, id = 'q1') => {
  const h = held(r);
  db.quotes.push({ id, converted_to_event_id: h.eventId });
  await h.settle(true);
};

beforeEach(() => {
  localStorage.clear();
  db.events = [];
  db.quotes = [];
  db.event_members = [];
  db.rehearsal_tasks = [];
  db.fail = [];
  db.slow = 0;
  inserts.length = 0;
  saveEventLineup.mockReset();
  saveEventLineup.mockImplementation(async (id: string, rows: Row[]) => {
    db.event_members.push(...rows.map((r) => ({ event_id: id, user_id: r.user_id })));
    return { error: null };
  });
});

describe('#160: what was saved, and what was not', () => {
  it('says which step is missing', () => {
    expect(savedQuoteMessage('Q-2026-0004', null, t)).toEqual({ message: 'Quote Q-2026-0004 saved', type: 'success' });
    expect(savedQuoteMessage('Q-2026-0004', 'date', t)).toEqual({ message: 'Quote Q-2026-0004 saved. Date: not held yet.', type: 'error' });
    expect(savedQuoteMessage('Q-2026-0004', 'lineup', t).message).toBe('Quote Q-2026-0004 saved. Lineup: not added to the date yet.');
  });

  it('a new quote: the hold and lineup results are read, never "saved" over a refusal', () => {
    const body = appSource.slice(appSource.indexOf('const saveNewQuote'), appSource.indexOf('const handleLinkedQuoteSave'));
    expect(body).toContain('const held = await holdNewQuoteDate(evD, memberRows as LineupRow[])');
    expect(body).toContain('hold.miss = held.miss');
    expect(body).toContain("if (hold.miss === 'lineup') markLineupOwed(savedQuote.id);");
    expect(body).toContain('savedQuoteMessage(savedQuote.quote_number, hold.miss, t)');
    expect(body).not.toContain("t('Quote {number} saved', { number: savedQuote.quote_number })");
    // Settled once, whatever the way out.
    expect(body.slice(body.lastIndexOf('} finally {'))).toMatch(/settleHold[\s\S]*\(saved\b/);
  });
});

describe('a saved quote: Try again', () => {
  beforeEach(() => {
    db.quotes = [{ id: 'q1', converted_to_event_id: null }];
    markQuoteHoldFailed('q1');
  });

  it('date: the hold, the quote pointed at it, its lineup; the next save has nothing left to hold', async () => {
    const r = await retryQuoteHold('q1', 'date', hold);
    expect(r).toEqual({ miss: null, eventId: db.events[0].id });
    expect(db.quotes[0].converted_to_event_id).toBe(r.eventId);
    expect(db.event_members).toEqual([{ event_id: r.eventId, user_id: 'u2' }]);
    expect(quoteHoldFailed('q1')).toBe(false);
    expect(holdTries()).toEqual([]);
  });

  it('refused again: still missing; a hold its quote does not point at is taken back', async () => {
    inserts.push(refused);
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: 'date', eventId: null });
    db.fail = [{ on: 'quotes.update', how: 'refused' }];
    expect((await retryQuoteHold('q1', 'date', hold)).miss).toBe('date');
    expect(db.events).toEqual([]);
    expect(quoteHoldFailed('q1')).toBe(true);
  });

  it('review M4: the quote is gone: a write that changed no row is not "Date held"', async () => {
    db.quotes = [];
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: 'date', eventId: null });
    expect(db.events).toEqual([]);
    expect(saveEventLineup).not.toHaveBeenCalled();
  });

  it('review M6: the gig was made and its reply lost: one gig in the end, never two', async () => {
    inserts.push(lostReply);
    expect((await retryQuoteHold('q1', 'date', hold)).miss).toBe('date');
    expect((await retryQuoteHold('q1', 'date', hold)).miss).toBeNull();
    expect(db.events.map((e) => e.id)).toEqual([db.quotes[0].converted_to_event_id]);
  });

  it('review M6: the same with no signal to take it back: the next try does', async () => {
    inserts.push(lostReply);
    db.fail = [{ on: 'quotes.select', how: 'refused' }];
    await retryQuoteHold('q1', 'date', hold);
    expect(db.events).toHaveLength(1);
    await retryQuoteHold('q1', 'date', { ...hold, event: gala('2027-02-21') });
    expect(days()).toEqual(['2027-02-21']);
  });

  it('review F3: the quote’s own save held the date meanwhile: that gig stays, the extra one is taken back', async () => {
    db.events = [{ id: 'e1', status: 'tentative' }];
    db.quotes[0].converted_to_event_id = 'e1';
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: null, eventId: 'e1' });
    expect(db.events.map((e) => e.id)).toEqual(['e1']);
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(quoteHoldFailed('q1')).toBe(false);
  });

  it('second review 7: the link is in, but it and its check got no answer: that gig stays, and gets its lineup', async () => {
    db.fail = [{ on: 'quotes.update', how: 'lost' }, { on: 'quotes.select', how: 'refused' }, { on: 'quotes.select', how: 'refused' }];
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: 'date', eventId: null });
    const gig = db.events[0].id;
    expect(lineupOwed('q1')).toBe(true);
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: null, eventId: gig });
    expect(db.events.map((e) => e.id)).toEqual([gig]);
    expect(db.event_members).toEqual([{ event_id: gig, user_id: 'u2' }]);
    expect(lineupOwed('q1')).toBe(false);
  });

  it('lineup: only the lineup; refused, it stays owed', async () => {
    saveEventLineup.mockResolvedValueOnce({ error: new Error('refused') });
    const r = await retryQuoteHold('q1', 'date', hold);
    expect(r.miss).toBe('lineup');
    expect(lineupOwed('q1')).toBe(true);
    expect(await retryQuoteHold('q1', 'lineup', { ...hold, eventId: r.eventId })).toEqual({ miss: null, eventId: r.eventId });
    expect(lineupOwed('q1')).toBe(false);
    expect(db.events).toHaveLength(1);
  });

  it('second review 6: a gig of an earlier try confirmed from the calendar is theirs: the date gets another', async () => {
    inserts.push(lostReply);
    db.fail = [{ on: 'quotes.select', how: 'refused' }];
    await holdSavedQuote('q1', gala());
    db.events[0].status = 'confirmed';
    const r = await holdSavedQuote('q1', gala('2027-02-21'));
    expect(r).toMatchObject({ mine: true, error: null });
    expect(days()).toEqual(['2027-02-14', '2027-02-21']);
  });
});

describe('a new quote saved again after a try that failed: one gig on the calendar', () => {
  it('saved: its gig stays, whatever comes after', async () => {
    const r = await save();
    expect(r).toMatchObject({ eventId: db.events[0].id, miss: null });
    await quoteSaved(r);
    expect(await sweepHolds()).toBe(false);
    expect(db.events).toHaveLength(1);
    expect(holdTries()).toEqual([]);
  });

  it('the gig landed, its reply was lost, and taking it back failed too: the next save clears it', async () => {
    inserts.push(lostReply);
    db.fail = [{ on: 'quotes.select', how: 'refused' }];
    expect(await save('2027-02-14')).toEqual({ offline: true });
    await vi.waitFor(() => expect(db.fail).toEqual([]));
    expect(days()).toEqual(['2027-02-14']);
    await quoteSaved(await save('2027-02-21'));
    expect(days()).toEqual(['2027-02-21']);
  });

  it('never saved (the wizard or the app was closed): taken back once there is signal', async () => {
    inserts.push(lostReply);
    db.fail = [{ on: 'events.delete', how: 'refused' }];
    await save();
    await vi.waitFor(() => expect(db.fail).toEqual([]));
    expect(await sweepHolds()).toBe(true);
    expect(db.events).toEqual([]);
    expect(holdTries()).toEqual([]);
  });

  it('no answer in time: it is not touched while on its way, and goes once it lands', async () => {
    const answer = late();
    expect(await save()).toEqual({ offline: true });
    await sweepHolds();
    expect(holdTries()).toHaveLength(1);
    answer('lands');
    await vi.waitFor(() => expect(holdTries()).toEqual([]));
    expect(db.events).toEqual([]);
  });

  it('third review M1: a first try slower than the second changes nothing of the second’s gig', async () => {
    const answer = late();
    await save('2027-02-14');
    const second = await save('2027-02-21', [...lineup, { user_id: 'u9' }]);
    await quoteSaved(second);
    answer('lands');
    await vi.waitFor(() => expect(holdTries()).toEqual([]));
    expect(db.events).toEqual([expect.objectContaining({ id: held(second).eventId, event_date: '2027-02-21' })]);
    expect(db.event_members.map((m) => m.user_id)).toEqual(['u2', 'u9']);
  });

  it('fourth review N2: two bad tries in a row, then a good one: one gig', async () => {
    inserts.push(lostReply);
    db.fail = [{ on: 'quotes.select', how: 'refused' }, { on: 'quotes.select', how: 'refused' }];
    await save('2027-02-14');
    const answer = late();
    await save('2027-02-21');
    answer('lands');
    await quoteSaved(await save('2027-02-21'));
    await vi.waitFor(() => expect(holdTries()).toEqual([]));
    expect(db.events.map((e) => e.id)).toEqual([db.quotes[0].converted_to_event_id]);
  });

  it('fourth review N1: the server refused the gig and the quote, then came back: the next save works at once', async () => {
    inserts.push(refused);
    const first = held(await save());
    expect(first).toMatchObject({ eventId: null, miss: 'date' });
    await first.settle(false);
    // It may still land: kept for a while, but in nobody's way.
    expect(holdTries()).toHaveLength(1);
    await quoteSaved(await save());
    expect(db.events).toHaveLength(1);
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ['Date'] });
    await sweepHolds();
    vi.useRealTimers();
    expect(holdTries()).toEqual([]);
  });

  it('the quote was refused: its gig goes', async () => {
    const r = held(await save());
    await r.settle(false);
    expect(db.events).toEqual([]);
  });

  it('the quote was saved and its reply lost: the gig it points at stays', async () => {
    const r = held(await save());
    db.quotes.push({ id: 'q1', converted_to_event_id: r.eventId });
    await r.settle(false);
    expect(db.events).toHaveLength(1);
    expect(holdTries()).toEqual([]);
  });

  it('a lineup refused, or a gig refused, is said', async () => {
    saveEventLineup.mockResolvedValueOnce({ error: new Error('refused') });
    expect(await save()).toMatchObject({ miss: 'lineup' });
    inserts.push(refused);
    expect(await save()).toMatchObject({ eventId: null, miss: 'date' });
  });
});

describe('a gig left behind is taken back only when nobody uses it', () => {
  const leave = async () => {
    inserts.push(lostReply);
    db.fail = [{ on: 'quotes.select', how: 'refused' }];
    await save();
    await vi.waitFor(() => expect(db.fail).toEqual([]));
    return db.events[0];
  };

  it.each<[string, (gig: Row) => void]>([
    ['a setlist', (g) => { g.setlist_id = 's1'; }],
    ['a to-do', (g) => { db.rehearsal_tasks = [{ id: 't1', event_id: g.id }]; }],
    ['an edit', (g) => { g.updated_at = 'later'; }],
    ['confirmed', (g) => { g.status = 'confirmed'; }],
    ['fourth review N5: a musician added', (g) => { db.event_members = [{ event_id: g.id, user_id: 'u7' }]; }],
    ['fourth review N3: another quote made from it', (g) => { db.quotes = [{ id: 'bobs', converted_to_event_id: g.id }]; }],
  ])('%s: theirs, it stays', async (_what, use) => {
    use(await leave());
    expect(await sweepHolds()).toBe(false);
    expect(db.events).toHaveLength(1);
    expect(holdTries()).toEqual([]);
  });

  it('only the quote’s lineup and its author on it: it goes', async () => {
    const gig = await leave();
    db.event_members = [{ event_id: gig.id, user_id: 'u2' }, { event_id: gig.id, user_id: 'me' }];
    expect(await sweepHolds()).toBe(true);
  });

  it.each(['quotes.select', 'events.select', 'rehearsal_tasks.select', 'event_members.select', 'events.delete'])('%s got no answer: it waits for the next time', async (on) => {
    await leave();
    db.fail = [{ on, how: 'refused' }];
    expect(await sweepHolds()).toBe(false);
    expect(db.events).toHaveLength(1);
    expect(holdTries()).toHaveLength(1);
    expect(await sweepHolds()).toBe(true);
  });
});

describe('fifth review P1: the clean-up never keeps a save waiting', () => {
  it('a request of it that never answers: the next saves work, and it goes on once it has given up', async () => {
    vi.useFakeTimers();
    try {
      keepHoldTry('ghost', []);
      vi.setSystemTime(Date.now() + 61_000);
      db.events = [{ id: 'ghost', status: 'tentative', setlist_id: null, created_at: 'x', updated_at: 'x' }];
      db.slow = null;
      void sweepHolds();
      await vi.advanceTimersByTimeAsync(10);
      db.slow = 0;
      const saving = save();
      await vi.advanceTimersByTimeAsync(1_100);
      const r = held(await saving);
      expect(r).toMatchObject({ miss: null });
      db.quotes.push({ id: 'q1', converted_to_event_id: null });
      const holding = holdSavedQuote('q1', gala('2027-02-21'));
      await vi.advanceTimersByTimeAsync(2_200);
      expect((await holding).mine).toBe(true);
      await vi.advanceTimersByTimeAsync(8_000);
      expect(db.events.map((e) => e.id)).not.toContain('ghost');
    } finally {
      vi.useRealTimers();
    }
  });

  it('sixth review Q1: an answer after the limit deletes nothing: somebody may use the gig by now', async () => {
    vi.useFakeTimers();
    try {
      keepHoldTry('ghost', []);
      vi.setSystemTime(Date.now() + 61_000);
      db.events = [{ id: 'ghost', status: 'tentative', setlist_id: null, created_at: 'x', updated_at: 'x' }];
      db.slow = 3_000;
      const sweep = sweepHolds();
      await vi.advanceTimersByTimeAsync(8_100);
      expect(await sweep).toBe(false);
      db.quotes = [{ id: 'bobs', converted_to_event_id: 'ghost' }];
      await vi.advanceTimersByTimeAsync(20_000);
      expect(db.events).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sixth review Q3: the app sweeps at launch, on reconnect and when it comes back to the front', () => {
    const effect = appSource.slice(appSource.indexOf('setQuoteHoldOwner(user.id)'), appSource.indexOf('const realBandRef'));
    expect(effect).toMatch(/takeBack\(\);\s/);
    expect(effect).toContain("window.addEventListener('online', takeBack)");
    expect(effect).toContain("document.addEventListener('visibilitychange', back)");
  });

  it('several tries that never landed and a slow network: the save still goes through', async () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < 6; i++) keepHoldTry(`never-${i}`, []);
      vi.setSystemTime(Date.now() + 61_000);
      db.slow = 450;
      const saving = holdNewQuoteDate(gala(), lineup);
      await vi.advanceTimersByTimeAsync(4_000);
      expect(await saving).toMatchObject({ miss: null, eventId: db.events[0].id });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('third review L1: another tab', () => {
  afterEach(() => Reflect.deleteProperty(navigator, 'locks'));

  it('fifth review P3: without the Locks API, a gig another tab made just now is left alone', async () => {
    await save();
    vi.resetModules();
    const otherTab = await import('../quoteSaveSteps');
    expect(await otherTab.sweepHolds()).toBe(false);
    expect(db.events).toHaveLength(1);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] });
    expect(await otherTab.sweepHolds()).toBe(true);
    vi.useRealTimers();
  });

  it('it never takes back the gig this tab is saving, and can save its own meanwhile', async () => {
    // Locks as the browser keeps them, shared by its tabs.
    const taken = new Map<string, Promise<unknown>>();
    const request = async (name: string, a: unknown, b?: unknown) => {
      const run = (b ?? a) as (lock: unknown) => unknown;
      if ((b ? (a as { ifAvailable?: boolean }) : {}).ifAvailable && taken.has(name)) return run(null);
      while (taken.has(name)) await taken.get(name);
      const work = Promise.resolve(run({ name }));
      taken.set(name, work);
      try { return await work; } finally { taken.delete(name); }
    };
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    const mine = await save('2027-02-14');
    vi.resetModules();
    const otherTab = await import('../quoteSaveSteps');
    expect(await otherTab.sweepHolds()).toBe(false);
    const theirs = await otherTab.holdNewQuoteDate(gala('2027-02-21'), lineup, 40);
    expect(theirs).toMatchObject({ miss: null });
    expect(days()).toEqual(['2027-02-14', '2027-02-21']);
    await quoteSaved(mine, 'q1');
    await held(theirs).settle(false);
    expect(days()).toEqual(['2027-02-14']);
    await vi.waitFor(() => expect(taken.size).toBe(0));
  });
});

it('nothing kept: nothing is asked', async () => {
  clearQuoteHoldFailed('q1');
  db.fail = [{ on: 'quotes.select', how: 'refused' }];
  await sweepHolds();
  expect(db.fail).toHaveLength(1);
});
