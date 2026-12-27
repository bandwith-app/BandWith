/**
 * 12-20 #142 #144 #161: the band's record of a client's answer and "Revert
 * to quote" (294). Accepted is two steps, each with its result (never a gig
 * "confirmed" the server did not confirm); the record carries its Undo; a
 * revert the server refuses says why.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (fn: string, args: unknown) => rpc(fn, args), from: (t: string) => from(t) },
  getSafeUser: async () => ({ data: { user: null } }),
}));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { LINEUP_BY_HAND, holdTries, keepHoldTry, lineupOwed, markLineupOwed } from '@/lib/quoteHoldFailed';
import { acceptQuote, confirmQuoteEventAsGig, putQuoteLineupOnGig, recordQuoteDeposit, markQuoteOutcome, undoQuoteOutcome, revertEventToQuote, isAnsweredMeanwhileError, gigFromAcceptedQuote } from '../quotes';
import { outcomeMessage, gigReasonText, revertRefusalText, revertDoneText, clientAnswerNotice } from '@/lib/quoteAnswer';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? `{${n}}`));
const missing = { code: 'PGRST202', message: 'Could not find the function' };

/** from('quotes').update(...).eq(...).in(…).select().maybeSingle() → row */
const quoteUpdate = (row: unknown) => {
  const chain: any = {
    update: () => chain, eq: () => chain, in: () => chain, select: () => chain,
    maybeSingle: async () => ({ data: row, error: null }),
  };
  return chain;
};

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
});

describe('#142: Accepted is two steps, each with its result', () => {
  it('294: the gig left on hold is reported as not confirmed, with the Undo record', async () => {
    rpc.mockResolvedValue({
      data: { quote: { id: 'q1', status: 'accepted' }, gig: { event_id: 'e1', confirmed: false, failed: 'BWQ22' }, undo: { outcome: 'accepted', at: 'x', quote: { status: 'sent' } } },
      error: null,
    });
    const r = await markQuoteOutcome('q1', 'accepted');
    expect(rpc).toHaveBeenCalledWith('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted', p_reason: null });
    expect(r.data?.gig).toEqual({ eventId: 'e1', confirmed: false });
    expect(r.data?.undo).toMatchObject({ outcome: 'accepted' });
    expect(outcomeMessage('ACCEPTED', r.data!.gig, t).message).toBe('Quote accepted, but the gig is not confirmed yet.');
    expect(outcomeMessage('ACCEPTED', { eventId: 'e1', confirmed: true }, t).message).toBe('Quote accepted. The gig is confirmed.');
  });

  it('a database before 294: the old writes, but the gig is confirmed through 261 and its result is read', async () => {
    from.mockImplementation(() => quoteUpdate({ id: 'q1', status: 'accepted', converted_to_event_id: 'e1' }));
    rpc.mockImplementation(async (fn: string) =>
      fn === 'bw_quote_mark_outcome' ? { data: null, error: missing }
        : fn === 'bw_quote_confirm_gig' ? { data: { event_id: 'e1', confirmed: false }, error: null }
          : { data: null, error: null },
    );
    const r = await markQuoteOutcome('q1', 'accepted');
    expect(rpc).toHaveBeenCalledWith('bw_quote_confirm_gig', { p_quote_id: 'q1' });
    expect(r.data?.gig).toEqual({ eventId: 'e1', confirmed: false });
    expect(r.data?.undo).toBeNull();
    // No raw write to the event that nobody checks.
    expect(from.mock.calls.map((c) => c[0])).not.toContain('events');
  });

  it('acceptQuote (legacy) says the gig was not confirmed when the step failed', async () => {
    from.mockImplementation(() => quoteUpdate({ id: 'q1', status: 'accepted', converted_to_event_id: 'e1' }));
    rpc.mockImplementation(async (fn: string) => (fn === 'bw_quote_confirm_gig' ? { data: null, error: { message: 'cancelled' } } : { data: null, error: null }));
    const r = await acceptQuote('q1');
    expect(r.gig).toEqual({ eventId: 'e1', confirmed: false });
  });
});

describe('review M3: why a gig cannot be confirmed', () => {
  it('294 returns the reason: the result carries it and the message says it', async () => {
    rpc.mockResolvedValue({
      data: { quote: { id: 'q1', status: 'accepted' }, gig: { event_id: 'e1', confirmed: false, failed: 'BWQ22', reason: 'cancelled' }, undo: { outcome: 'accepted', at: 'x', quote: { status: 'sent' } } },
      error: null,
    });
    const r = await markQuoteOutcome('q1', 'accepted');
    expect(r.data?.gig).toEqual({ eventId: 'e1', confirmed: false, reason: 'cancelled' });
    expect(outcomeMessage('ACCEPTED', r.data!.gig, t).message).toBe('Quote accepted. The gig was canceled, so it can’t be confirmed.');
    expect(new Set((['cancelled', 'not_on_hold', 'played'] as const).map((x) => gigReasonText(x, t))).size).toBe(3);
  });

  it('Try again: a cancelled or played gig comes with its reason (a played one counts as confirmed); a hold that may confirm has none', async () => {
    const statusIs = (status: string) =>
      from.mockImplementation(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { status }, error: null }) }) }) }));
    rpc.mockResolvedValue({ data: { event_id: 'e1', confirmed: false }, error: null });
    statusIs('cancelled');
    expect((await gigFromAcceptedQuote('q1')).data).toMatchObject({ confirmed: false, reason: 'cancelled' });
    statusIs('completed');
    expect((await gigFromAcceptedQuote('q1')).data).toMatchObject({ confirmed: true, reason: 'played' });
    statusIs('draft');
    expect((await gigFromAcceptedQuote('q1')).data).toMatchObject({ confirmed: false, reason: 'not_on_hold' });
    statusIs('tentative');
    const r = await gigFromAcceptedQuote('q1');
    expect(r).toEqual({ data: { eventId: 'e1', created: false, confirmed: false }, error: null });
  });
});

describe('#144: Undo, and an answer that came first', () => {
  it('Undo sends the record back; "changed" undoes nothing', async () => {
    rpc.mockResolvedValueOnce({ data: { undone: true, quote: { id: 'q1', status: 'sent' } }, error: null });
    const undo = { outcome: 'declined', at: 'x' };
    const r = await undoQuoteOutcome('q1', undo);
    expect(rpc).toHaveBeenCalledWith('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: undo });
    expect(r.data).toEqual({ undone: true, quote: { id: 'q1', status: 'sent' } });
    rpc.mockResolvedValueOnce({ data: { undone: false, reason: 'changed' }, error: null });
    expect((await undoQuoteOutcome('q1', undo)).data?.undone).toBe(false);
    // Review 4 L4: the 10 minutes are over: its own reason, not "changed".
    rpc.mockResolvedValueOnce({ data: { undone: false, reason: 'too_late' }, error: null });
    expect((await undoQuoteOutcome('q1', undo)).data).toEqual({ undone: false, quote: null, reason: 'too_late' });
  });

  it('BWQ21: the client answered meanwhile', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'BWQ21', message: 'This quote was answered meanwhile' } });
    const r = await markQuoteOutcome('q1', 'declined');
    expect(isAnsweredMeanwhileError(r.error)).toBe(true);
    expect(from).not.toHaveBeenCalled();
  });
});

describe('#161: "Revert to quote" refused says why', () => {
  it('the deposit is paid', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e1', undone: false, reason: 'deposit_paid' }, error: null });
    const r = await revertEventToQuote({ eventId: 'e1' });
    expect(rpc).toHaveBeenCalledWith('bw_event_revert_to_quote', { p_event_id: 'e1' });
    expect(r).toEqual({ undone: false, reason: 'deposit_paid' });
    expect(revertRefusalText(r.reason, t)).toBe('Can’t go back: the deposit is already paid');
  });

  it('each reason has its own words; an unknown one still says it did not happen', () => {
    const texts = (['deposit_paid', 'paid', 'played', 'not_confirmed', 'unknown'] as const).map((r) => revertRefusalText(r, t));
    expect(new Set(texts).size).toBe(5);
    for (const x of texts) expect(x).toMatch(/^Can’t go back/);
  });

  it('done: the client\'s own yes stays, and the toast says so', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e1', undone: true, quote_kept: true }, error: null });
    const r = await revertEventToQuote({ eventId: 'e1' });
    expect(r).toEqual({ undone: true, quoteKept: true });
    expect(revertDoneText(true, t)).toMatch(/client’s yes on their page stays/);
  });

  it('Event Detail\'s revert (no Undo record) goes through 294 and shows the reason', () => {
    const body = appSource.slice(appSource.indexOf('const handleRevertQuote'), appSource.indexOf('const handleRevertQuote') + 3000);
    expect(body).toContain('revertEventToQuote');
    expect(body).toContain('revertRefusalText(');
  });
});

describe('#145: the client answered while the quote is open', () => {
  const before = { status: 'NEGOTIATING', total: 4700, clientName: 'Emma', acceptedOptionId: undefined, quoteOptions: [{ id: 'p', name: 'Premium' }] } as any;
  const after = { ...before, status: 'ACCEPTED', total: 5400, acceptedOptionId: 'p' };
  const money = (n: number) => `$${n.toLocaleString('en-US')}`;
  it('names the option and the new total', () => {
    expect(clientAnswerNotice(before, after, t, money)).toBe('Emma chose Premium. The total is now $5,400.');
  });
  it('nothing new: nothing said', () => {
    expect(clientAnswerNotice(before, { ...before, status: 'VIEWED' }, t, money)).toBeNull();
  });
});

describe('#308: a gig confirmed from the quotes screen is on the calendar at once', () => {
  it('the quotes screen tells the app, which reloads the events (the open gig page follows them)', () => {
    expect(appSource).toMatch(/onGigChanged=\{\(\) => \{ void refetchEvents\?\.\(\);/);
  });
});

describe('third review (L3, L5)', () => {
  it('L3: declined with no gig: the one an earlier try left on hold with no reply goes', async () => {
    // Made a while ago (a new one may be another tab's).
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() - 61_000);
    keepHoldTry('ghost', []);
    now.mockRestore();
    rpc.mockResolvedValue({ data: { quote: { id: 'q1', status: 'declined' }, gig: null, undo: null }, error: null });
    const removed = vi.fn();
    const gig = { id: 'ghost', status: 'tentative', setlist_id: null, created_by: 'me', created_at: 'x', updated_at: 'x' };
    from.mockImplementation((table: string) => {
      const none: any = { limit: async () => ({ data: [], error: null }), maybeSingle: async () => ({ data: gig, error: null }), then: (res: (v: unknown) => void) => res({ data: [], error: null }) };
      return {
        select: () => ({ eq: () => none }),
        delete: () => ({ eq: (_c: string, id: string) => ({ eq: async () => (removed(table, id), { error: null }) }) }),
      };
    });
    expect((await markQuoteOutcome('q1', 'declined')).error).toBeNull();
    expect(removed).toHaveBeenCalledWith('events', 'ghost');
    expect(holdTries()).toEqual([]);
  });

  /** The gig as it is, and who is on it (besides its author). */
  const onTheGig = (status: string, ...ids: string[]) =>
    from.mockImplementation((table: string) => ({
      select: () => ({
        eq: () =>
          table === 'events'
            ? { maybeSingle: async () => ({ data: { status, created_by: 'author' }, error: null }) }
            : Promise.resolve({ data: ['author', ...ids].map((user_id) => ({ user_id })), error: null }),
      }),
    }));

  it.each([
    // Sixth review Q2: before it is confirmed, said (the step that confirms it does).
    ['somebody the quote doesn’t have, before it is confirmed', 'tentative', 'sam', LINEUP_BY_HAND],
    ['somebody else, once it is confirmed', 'confirmed', 'sam', null],
    ['only one of the quote’s, once it is confirmed', 'confirmed', '55555555-5555-4555-8555-555555555555', null],
  ])('fifth review P2: a lineup done by hand (%s) is the gig’s: nobody is added', async (_what, status, id, said) => {
    onTheGig(status, id);
    const lineup = ['44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555'].map((user_id) => ({ user_id, instrument: 'Bass', fee: 200 }));
    expect(await putQuoteLineupOnGig('e1', lineup)).toBe(said);
    expect(rpc).not.toHaveBeenCalled();
    // Only its author on it: nothing was done by hand.
    onTheGig(status);
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await putQuoteLineupOnGig('e1', lineup)).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('L5: an owed lineup adds only who is missing: a fee typed in the gig stays', async () => {
    const LEO = '44444444-4444-4444-8444-444444444444';
    const MAYA = '55555555-5555-4555-8555-555555555555';
    onTheGig('tentative', LEO);
    rpc.mockResolvedValue({ data: null, error: null });
    const leo = { user_id: LEO, instrument: 'Bass', fee: 200 };
    expect(await putQuoteLineupOnGig('e1', [leo, { user_id: MAYA, instrument: 'Vocals', fee: 300 }])).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
    const sent = JSON.stringify(rpc.mock.calls[0]);
    expect(sent).toContain(MAYA);
    expect(sent).not.toContain(LEO);
    // Everyone is on it already: nothing to write.
    rpc.mockClear();
    expect(await putQuoteLineupOnGig('e1', [leo])).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});

// Confirming the gig adds nobody (261), and an accepted quote can't be saved again: the lineup
// still owed goes on before each step that confirms it, and one that can't is said.
describe('fourth review N4: every way to confirm the gig puts the owed lineup on first', () => {
  const LEO = '44444444-4444-4444-8444-444444444444';
  let lineupRefused = false;
  beforeEach(() => {
    localStorage.clear();
    lineupRefused = false;
    markLineupOwed('q1');
    const quote = { id: 'q1', status: 'accepted', converted_to_event_id: 'e1', event_date: '2027-02-14' };
    from.mockImplementation((table: string) => {
      const rows = table === 'quote_musicians' ? [{ user_id: LEO, instrument: 'Bass', fee: 200 }] : table === 'quotes' ? [{ id: 'q1' }] : [];
      const chain: any = {
        select: () => chain, eq: () => chain, in: () => chain, order: () => chain, limit: () => chain,
        single: async () => ({ data: quote, error: null }),
        maybeSingle: async () => ({ data: quote, error: null }),
        then: (res: (v: unknown) => void) => res({ data: rows, error: null }),
      };
      return chain;
    });
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'bw_save_event_lineup') return lineupRefused ? { data: null, error: { message: 'refused' } } : { data: null, error: null };
      if (fn === 'bw_quote_mark_outcome') return { data: { quote, gig: { event_id: 'e1', confirmed: true }, undo: null }, error: null };
      return { data: { event_id: 'e1', confirmed: true, received: true }, error: null };
    });
  });

  it.each<[string, string, () => Promise<{ lineupError?: boolean } | null>]>([
    ['the answer', 'bw_quote_mark_outcome', async () => (await markQuoteOutcome('q1', 'accepted')).data],
    ['Confirm gig, Try again', 'bw_quote_confirm_gig', async () => (await gigFromAcceptedQuote('q1')).data],
    ['Deposit received', 'bw_quote_deposit_received', async () => (await recordQuoteDeposit('q1', { method: 'cash' })).data],
    ['Confirm as Gig in the calendar', 'bw_event_confirm_as_gig', () => confirmQuoteEventAsGig({ eventId: 'e1' })],
  ])('%s', async (_what, step, confirm) => {
    lineupRefused = true;
    expect((await confirm())?.lineupError).toBe(true);
    expect(lineupOwed('q1')).toBe(true);
    lineupRefused = false;
    rpc.mockClear();
    expect((await confirm())?.lineupError).toBeUndefined();
    const calls = rpc.mock.calls.map(([fn]) => fn);
    expect(calls.indexOf('bw_save_event_lineup')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('bw_save_event_lineup')).toBeLessThan(calls.indexOf(step));
    expect(lineupOwed('q1')).toBe(false);
    // Nothing owed: nothing more is written.
    rpc.mockClear();
    await confirm();
    expect(rpc.mock.calls.map(([fn]) => fn)).not.toContain('bw_save_event_lineup');
  });
});
