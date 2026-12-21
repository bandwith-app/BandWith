/**
 * 12-20 #160: "Quote Q-2026-0004 saved" was said when the date hold or its
 * lineup had been refused. Now the message names what is missing, and Try
 * again redoes only that step.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

const createEvent = vi.fn();
const saveEventLineup = vi.fn();
const quoteUpdate = vi.fn();
const eventDelete = vi.fn();
const eventUpdate = vi.fn();
const held = { id: null as string | null, readError: null as { message: string } | null };
const T0 = '2026-12-20T18:00:00Z';
const UNTOUCHED = { status: 'tentative', setlist_id: null, created_at: T0, updated_at: T0 };
/** Quotes that point at a gig, who is on it, the gig as the calendar has it (null: not there) and its to-dos. */
const db = {
  quotesOf: [] as { id: string }[],
  quotes: [] as { id: string; status: string; converted_to_event_id: string | null }[],
  members: [] as { user_id: string }[],
  gig: UNTOUCHED as Record<string, unknown> | null,
  todos: [] as { id: string }[],
};
const memberDelete = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (v: unknown) => ({
        eq: (_c: string, id: string) => ({
          // The quote: linked only while no gig holds its date.
          is: () => ({ select: async () => quoteUpdate(table, v, id) }),
          // The gig found again: only while it is still on hold.
          eq: () => ({ select: async () => eventUpdate(id, v) }),
        }),
      }),
      select: () => ({
        in: async () => ({ data: db.quotes, error: null }),
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'events') return { data: db.gig, error: null };
            return held.readError ? { data: null, error: held.readError } : { data: { converted_to_event_id: held.id }, error: null };
          },
          limit: async () => ({ data: table === 'rehearsal_tasks' ? db.todos : db.quotesOf, error: null }),
          then: (res: (v: unknown) => void) => res({ data: db.members, error: null }),
        }),
      }),
      delete: () => ({
        eq: (_c: string, id: string) => ({
          // A gig: only while it is still on hold.
          eq: async (col: string, v: string) => (col === 'status' && v === 'tentative' ? eventDelete(table, id) : { error: new Error('no status') }),
          in: async (_col: string, users: string[]) => memberDelete(id, users),
        }),
      }),
    }),
  },
}));
vi.mock('@/lib/services/events', () => ({ createEvent: (e: unknown) => createEvent(e) }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ saveEventLineup: (id: string, rows: unknown) => saveEventLineup(id, rows) }));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { dropHoldEvent, dropSettledHolds, holdNewQuoteDate, makeHoldEvent, newQuoteSent, retryQuoteHold, savedQuoteMessage, settleNewQuoteHold, takeBackLooseHold } from '../quoteSaveSteps';
import { holdEventId, keptHoldEventId, lineupOwed, looseHold, markQuoteHoldFailed, quoteHoldFailed } from '../quoteHoldFailed';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? `{${n}}`));
const hold = { event: { band_id: 'b1', title: 'Year-End Gala', status: 'tentative' }, lineup: [{ user_id: 'u2', status: 'pending' }] as any };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  createEvent.mockReset();
  eventUpdate.mockReset();
  held.id = null;
  held.readError = null;
  db.quotesOf = [];
  db.members = [];
  db.quotes = [];
  db.gig = UNTOUCHED;
  db.todos = [];
  memberDelete.mockResolvedValue({ error: null });
  quoteUpdate.mockResolvedValue({ data: [{ id: 'q1' }], error: null });
  eventDelete.mockResolvedValue({ error: null });
});

describe('#160: what was saved, and what was not', () => {
  it('says which step is missing', () => {
    expect(savedQuoteMessage('Q-2026-0004', null, t)).toEqual({ message: 'Quote Q-2026-0004 saved', type: 'success' });
    expect(savedQuoteMessage('Q-2026-0004', 'date', t)).toEqual({ message: 'Quote Q-2026-0004 saved. Date: not held yet.', type: 'error' });
    expect(savedQuoteMessage('Q-2026-0004', 'lineup', t).message).toBe('Quote Q-2026-0004 saved. Lineup: not added to the date yet.');
  });

  it('Try again (date): holds it, adds the lineup and points the quote at it', async () => {
    createEvent.mockResolvedValue({ data: { id: 'e9' }, error: null });
    saveEventLineup.mockResolvedValue({ error: null });
    const r = await retryQuoteHold('q1', 'date', hold);
    expect(r).toEqual({ miss: null, eventId: 'e9' });
    expect(quoteUpdate).toHaveBeenCalledWith('quotes', { converted_to_event_id: 'e9' }, 'q1');
    expect(saveEventLineup).toHaveBeenCalledWith('e9', hold.lineup);
  });

  it('Try again refused again: still missing; a hold its quote does not point at is taken back', async () => {
    createEvent.mockResolvedValueOnce({ data: null, error: new Error('refused') });
    expect((await retryQuoteHold('q1', 'date', hold)).miss).toBe('date');
    createEvent.mockResolvedValueOnce({ data: { id: 'e9' }, error: null });
    quoteUpdate.mockResolvedValueOnce({ error: new Error('refused') });
    expect((await retryQuoteHold('q1', 'date', hold)).miss).toBe('date');
    expect(eventDelete).toHaveBeenCalledWith('events', 'e9');
  });

  it('review M4: a write that changed no row (no error) is not "Date held": the hold is taken back', async () => {
    createEvent.mockResolvedValueOnce({ data: { id: 'e9' }, error: null });
    quoteUpdate.mockResolvedValueOnce({ data: [], error: null });
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: 'date', eventId: null });
    expect(eventDelete).toHaveBeenCalledWith('events', 'e9');
    expect(saveEventLineup).not.toHaveBeenCalled();
  });

  it('review M6: the gig was made and its reply lost: the next try finds the same gig, never a second one', async () => {
    markQuoteHoldFailed('q1', 'e1');
    createEvent.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key' } });
    eventUpdate.mockResolvedValueOnce({ data: [{ id: 'e1' }], error: null });
    saveEventLineup.mockResolvedValue({ error: null });
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: null, eventId: 'e1' });
    expect(createEvent.mock.calls[0][0]).toMatchObject({ id: 'e1' });
    expect(eventUpdate).toHaveBeenCalledWith('e1', { title: 'Year-End Gala', status: 'tentative' });
    expect(quoteUpdate).toHaveBeenCalledWith('quotes', { converted_to_event_id: 'e1' }, 'q1');
    // Held: the next save has nothing left to hold.
    expect(quoteHoldFailed('q1')).toBe(false);
  });

  it('review M6: every try of the same quote uses one id', async () => {
    createEvent.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    await retryQuoteHold('q1', 'date', hold);
    await retryQuoteHold('q1', 'date', hold);
    const [a, b] = createEvent.mock.calls.map(([e]) => e.id);
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(holdEventId('q2')).not.toBe(a);
  });

  it('review F3: the quote’s own save held the date meanwhile: that gig stays, the extra one is taken back', async () => {
    markQuoteHoldFailed('q1');
    createEvent.mockResolvedValueOnce({ data: { id: 'e9' }, error: null });
    quoteUpdate.mockResolvedValueOnce({ data: [], error: null });
    held.id = 'e1';
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: null, eventId: 'e1' });
    expect(eventDelete).toHaveBeenCalledWith('events', 'e9');
    expect(saveEventLineup).not.toHaveBeenCalled();
    expect(quoteHoldFailed('q1')).toBe(false);
  });

  it('Try again (lineup): only the lineup', async () => {
    saveEventLineup.mockResolvedValue({ error: null });
    const r = await retryQuoteHold('q1', 'lineup', { ...hold, eventId: 'e1' });
    expect(r).toEqual({ miss: null, eventId: 'e1' });
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('a new quote: the hold and lineup results are read, never "saved" over a refusal', () => {
    const body = appSource.slice(appSource.indexOf('const saveNewQuote'), appSource.indexOf('const handleLinkedQuoteSave'));
    expect(body).toContain('const held = await holdNewQuoteDate(realBand.id, evD, memberRows as LineupRow[])');
    expect(body).toContain('hold.miss = held.miss');
    expect(body).toContain('savedQuoteMessage(savedQuote.quote_number, hold.miss, t)');
    expect(body).not.toContain("t('Quote {number} saved', { number: savedQuote.quote_number })");
  });
});

const lost = { data: null, error: new Error('Failed to fetch') };
const duplicate = { data: null, error: { code: '23505', message: 'duplicate key' } };
const triedIds = () => createEvent.mock.calls.map(([e]) => e.id);

describe('second review (1): a new quote saved again after a lost reply is the same gig', () => {
  const S = 'b1';
  const save = () => holdNewQuoteDate(S, hold.event, hold.lineup, 40);

  it('the gig landed, its reply was lost, and taking it back failed too: the next save takes that gig over', async () => {
    createEvent.mockResolvedValueOnce(lost).mockResolvedValueOnce(duplicate);
    eventDelete.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
    eventUpdate.mockImplementation(async (id: string) => ({ data: [{ id }], error: null }));
    saveEventLineup.mockResolvedValue({ error: null });
    expect(await save()).toEqual({ offline: true });
    await settleNewQuoteHold(S);
    const again = await save();
    const [first, second] = triedIds();
    expect(second).toBe(first);
    expect(again).toEqual({ eventId: first, miss: null, triedId: first });
    newQuoteSent(S);
    await settleNewQuoteHold(S, { triedId: first });
    // Its quote holds it: never taken back later.
    eventDelete.mockClear();
    expect(await takeBackLooseHold(S)).toBe(false);
    expect(eventDelete).not.toHaveBeenCalled();
  });

  it('never saved (the wizard or the app was closed): taken back once there is signal', async () => {
    createEvent.mockResolvedValueOnce(lost);
    eventDelete.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
    await save();
    await settleNewQuoteHold(S);
    const id = triedIds()[0];
    expect(looseHold(S)?.id).toBe(id);
    expect(await takeBackLooseHold(S)).toBe(true);
    expect(eventDelete).toHaveBeenLastCalledWith('events', id);
    expect(looseHold(S)).toBeNull();
  });

  it('no answer in time: it lands later and is taken back, unless the next save has it', async () => {
    let land!: (v: unknown) => void;
    createEvent.mockReturnValueOnce(new Promise((r) => (land = r)));
    expect(await save()).toEqual({ offline: true });
    await settleNewQuoteHold(S);
    // On its way: nothing to take back yet.
    expect(eventDelete).not.toHaveBeenCalled();
    const id = triedIds()[0];
    land({ data: { id }, error: null });
    await vi.waitFor(() => expect(eventDelete).toHaveBeenCalledWith('events', id));

    eventDelete.mockClear();
    let late!: (v: unknown) => void;
    createEvent.mockReturnValueOnce(new Promise((r) => (late = r)));
    await save();
    await settleNewQuoteHold(S);
    createEvent.mockResolvedValueOnce(duplicate);
    eventUpdate.mockImplementation(async (x: string) => ({ data: [{ id: x }], error: null }));
    saveEventLineup.mockResolvedValue({ error: null });
    const next = await save();
    late({ data: { id: triedIds()[1] }, error: null });
    await new Promise((r) => setTimeout(r, 10));
    expect(next).toMatchObject({ eventId: triedIds()[1] });
    expect(eventDelete).not.toHaveBeenCalled();
  });

  it('the quote was sent and its reply lost: a gig a quote points at stays, and the next quote gets its own', async () => {
    createEvent.mockImplementation(async (e: { id: string }) => ({ data: { id: e.id }, error: null }));
    saveEventLineup.mockResolvedValue({ error: null });
    await save();
    newQuoteSent(S);
    db.quotesOf = [{ id: 'q1' }];
    await settleNewQuoteHold(S);
    expect(eventDelete).not.toHaveBeenCalled();
    await save();
    expect(triedIds()[1]).not.toBe(triedIds()[0]);
  });

  it('third review M1: a first try slower than the second writes nothing over the second’s gig', async () => {
    let answer!: (v: unknown) => void;
    createEvent.mockReturnValueOnce(new Promise((res) => (answer = res)));
    await save();
    await settleNewQuoteHold(S);
    createEvent.mockImplementationOnce(async (e: { id: string }) => ({ data: { id: e.id }, error: null }));
    saveEventLineup.mockResolvedValue({ error: null });
    const second = await holdNewQuoteDate(S, { ...hold.event, title: 'Second' }, [...hold.lineup, { user_id: 'u9' }] as any, 40);
    if (second.offline) throw new Error('not offline');
    db.quotesOf = [{ id: 'q1' }];
    newQuoteSent(S);
    await settleNewQuoteHold(S, { triedId: second.triedId });
    db.members = [{ user_id: 'u2' }, { user_id: 'u9' }];
    eventUpdate.mockImplementation(async (id: string) => ({ data: [{ id }], error: null }));
    answer(duplicate);
    await new Promise((res) => setTimeout(res, 10));
    expect(eventUpdate).not.toHaveBeenCalled();
    expect(memberDelete).not.toHaveBeenCalled();
    expect(eventDelete).not.toHaveBeenCalled();
  });

  it('the first try lands after the second one failed and was taken back: it goes too', async () => {
    let answer!: (v: unknown) => void;
    createEvent.mockReturnValueOnce(new Promise((res) => (answer = res)));
    await save();
    await settleNewQuoteHold(S);
    const id = triedIds()[0];
    createEvent.mockResolvedValueOnce({ data: { id }, error: null });
    saveEventLineup.mockResolvedValue({ error: null });
    await save();
    await settleNewQuoteHold(S);
    expect(eventDelete).toHaveBeenCalledTimes(1);
    expect(looseHold(S)).toBeNull();
    answer({ data: { id }, error: null });
    await vi.waitFor(() => expect(eventDelete).toHaveBeenCalledTimes(2));
  });

  describe('third review L1: another tab', () => {
    afterEach(() => Reflect.deleteProperty(navigator, 'locks'));
    it('its take-back waits for no save: skipped while this tab saves, done after', async () => {
      // Locks as the browser keeps them, shared by its tabs.
      const busy = new Map<string, Promise<unknown>>();
      const request = async (name: string, opts: { ifAvailable?: boolean }, run: (lock: unknown) => unknown) => {
        if (opts.ifAvailable && busy.has(name)) return run(null);
        while (busy.has(name)) await busy.get(name);
        const work = Promise.resolve(run({ name }));
        busy.set(name, work);
        try { return await work; } finally { busy.delete(name); }
      };
      Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
      createEvent.mockImplementation(async (e: { id: string }) => ({ data: { id: e.id }, error: null }));
      saveEventLineup.mockResolvedValue({ error: null });
      await save();
      vi.resetModules();
      const otherTab = await import('../quoteSaveSteps');
      expect(await otherTab.takeBackLooseHold(S)).toBe(false);
      expect(eventDelete).not.toHaveBeenCalled();
      await settleNewQuoteHold(S);
      expect(eventDelete).toHaveBeenCalledTimes(1);
      expect(busy.size).toBe(0);
      // And this tab can save again.
      expect(await save()).toMatchObject({ miss: null });
      await settleNewQuoteHold(S);
    });
  });

  it.each([
    ['a setlist', () => { db.gig = { ...UNTOUCHED, setlist_id: 's1' }; }],
    ['a to-do', () => { db.todos = [{ id: 't1' }]; }],
    ['an edit', () => { db.gig = { ...UNTOUCHED, updated_at: '2026-12-20T19:00:00Z' }; }],
    ['confirmed', () => { db.gig = { ...UNTOUCHED, status: 'confirmed' }; }],
  ])('third review L2: a gig someone started using since (%s) is theirs: not taken back', async (_what, use) => {
    createEvent.mockResolvedValueOnce(lost);
    db.gig = null;
    await save();
    await settleNewQuoteHold(S);
    // Not there yet: it may still land, so its id stays.
    expect(looseHold(S)).not.toBeNull();
    db.gig = UNTOUCHED;
    use();
    expect(await takeBackLooseHold(S)).toBe(false);
    expect(eventDelete).not.toHaveBeenCalled();
    expect(looseHold(S)).toBeNull();
  });

  it('L2: this app’s own update of a gig it found again is not someone using it', async () => {
    createEvent.mockResolvedValueOnce(duplicate);
    eventUpdate.mockImplementation(async (id: string) => ({ data: [{ id, updated_at: '2026-12-20T19:00:00Z' }], error: null }));
    saveEventLineup.mockResolvedValue({ error: null });
    await save();
    db.gig = { ...UNTOUCHED, updated_at: '2026-12-20T19:00:00Z' };
    await settleNewQuoteHold(S);
    expect(eventDelete).toHaveBeenCalledTimes(1);
  });

  it('L2: the same when the date is still owed to the saved quote: declined later, its gig goes', async () => {
    createEvent.mockResolvedValueOnce(duplicate);
    eventUpdate.mockImplementation(async (id: string) => ({ data: [{ id, updated_at: '2026-12-20T19:00:00Z' }], error: null }));
    db.members = [{ user_id: 'someone-else' }];
    memberDelete.mockResolvedValue({ error: { message: 'refused' } });
    const held = await save();
    if (held.offline) throw new Error('not offline');
    expect(held).toMatchObject({ eventId: null, miss: 'date' });
    markQuoteHoldFailed('q1', held.triedId);
    await settleNewQuoteHold(S, { triedId: held.triedId });
    expect(eventDelete).not.toHaveBeenCalled();
    db.gig = { ...UNTOUCHED, updated_at: '2026-12-20T19:00:00Z' };
    expect(await dropHoldEvent('q1', null)).toBe(true);
    expect(eventDelete).toHaveBeenCalledTimes(1);
  });

  it('a lineup refused, or a gig refused, is said', async () => {
    createEvent.mockImplementationOnce(async (e: { id: string }) => ({ data: { id: e.id }, error: null })).mockResolvedValueOnce({ data: null, error: new Error('refused') });
    saveEventLineup.mockResolvedValueOnce({ error: new Error('refused') });
    expect(await save()).toMatchObject({ miss: 'lineup' });
    expect(await save()).toMatchObject({ eventId: null, miss: 'date' });
  });

  it('taken over: who an earlier try put on it, and is not on the quote now, leaves', async () => {
    createEvent.mockResolvedValueOnce(duplicate);
    eventUpdate.mockImplementation(async (id: string) => ({ data: [{ id }], error: null }));
    db.members = [{ user_id: 'u2' }, { user_id: 'u7' }];
    await makeHoldEvent('q1', hold.event, hold.lineup);
    expect(memberDelete).toHaveBeenCalledWith(holdEventId('q1'), ['u7']);
  });
});

describe('second review (5, 6, 7): the gig of a lost reply', () => {
  it('5: the date is settled with another gig: the one left behind goes; the one holding it stays', async () => {
    markQuoteHoldFailed('q1', 'e1');
    await dropHoldEvent('q1', 'e2');
    expect(eventDelete).toHaveBeenCalledWith('events', 'e1');
    expect(keptHoldEventId('q1')).toBeNull();
    eventDelete.mockClear();
    markQuoteHoldFailed('q1', 'e1');
    held.id = 'e1';
    await dropHoldEvent('q1');
    expect(eventDelete).not.toHaveBeenCalled();
    expect(keptHoldEventId('q1')).toBeNull();
  });

  it('5: not reached: its id is kept for the next time', async () => {
    markQuoteHoldFailed('q1', 'e1');
    eventDelete.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
    expect(await dropHoldEvent('q1', null)).toBe(false);
    expect(keptHoldEventId('q1')).toBe('e1');
  });

  it('6: confirmed or canceled from the calendar meanwhile: that one is theirs, the date gets another', async () => {
    markQuoteHoldFailed('q1', 'e1');
    createEvent.mockResolvedValueOnce(duplicate).mockImplementationOnce(async (e: { id: string }) => ({ data: { id: e.id }, error: null }));
    eventUpdate.mockResolvedValueOnce({ data: [], error: null });
    const r = await makeHoldEvent('q1', hold.event);
    expect(r.error).toBeNull();
    expect(r.id).toBeTruthy();
    expect(r.id).not.toBe('e1');
    expect(eventDelete).not.toHaveBeenCalled();
  });

  it('7: the link and its check both got no answer: the gig is not deleted, and the next try finds it linked', async () => {
    markQuoteHoldFailed('q1', 'e1');
    createEvent.mockResolvedValueOnce({ data: { id: 'e1' }, error: null });
    quoteUpdate.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    held.readError = { message: 'Failed to fetch' };
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: 'date', eventId: null });
    expect(eventDelete).not.toHaveBeenCalled();
    held.readError = null;
    held.id = 'e1';
    createEvent.mockResolvedValueOnce(duplicate);
    eventUpdate.mockResolvedValueOnce({ data: [{ id: 'e1' }], error: null });
    quoteUpdate.mockResolvedValueOnce({ data: [], error: null });
    saveEventLineup.mockResolvedValue({ error: null });
    expect(await retryQuoteHold('q1', 'date', hold)).toEqual({ miss: null, eventId: 'e1' });
    expect(eventDelete).not.toHaveBeenCalled();
  });
});

describe('third review (L3, L4)', () => {
  it('L3: at launch, the gig left behind goes for quotes declined, deleted or with their own gig; an open quote keeps its id', async () => {
    for (const [q, e] of [['open', 'e1'], ['declined', 'e2'], ['deleted', 'e3'], ['linked', 'e4'], ['own', 'e5']]) markQuoteHoldFailed(q, e);
    db.quotes = [
      { id: 'open', status: 'draft', converted_to_event_id: null },
      { id: 'declined', status: 'declined', converted_to_event_id: null },
      { id: 'linked', status: 'sent', converted_to_event_id: 'other' },
      { id: 'own', status: 'sent', converted_to_event_id: 'e5' },
    ];
    await dropSettledHolds();
    expect(eventDelete.mock.calls.map(([, id]) => id)).toEqual(['e2', 'e3', 'e4']);
    expect(['open', 'declined', 'deleted', 'linked', 'own'].map(keptHoldEventId)).toEqual(['e1', null, null, null, null]);
  });

  it('L4: a lineup refused by Try again stays owed; once it is in, nothing is', async () => {
    createEvent.mockResolvedValue({ data: { id: 'e9' }, error: null });
    saveEventLineup.mockResolvedValueOnce({ error: new Error('refused') }).mockResolvedValueOnce({ error: null });
    expect((await retryQuoteHold('q1', 'date', hold)).miss).toBe('lineup');
    expect(lineupOwed('q1')).toBe(true);
    await retryQuoteHold('q1', 'lineup', { ...hold, eventId: 'e9' });
    expect(lineupOwed('q1')).toBe(false);
  });

  it('L4: a new quote saved without its lineup says so to the answer', () => {
    const body = appSource.slice(appSource.indexOf('const saveNewQuote'), appSource.indexOf('const handleLinkedQuoteSave'));
    expect(body).toContain("if (hold.miss === 'lineup') markLineupOwed(savedQuote.id);");
  });
});
