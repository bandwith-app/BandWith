/**
 * Codex delta 12-17 (H8, rev 2 #3 #8): "Confirm as Gig" on a quote's date in
 * Event Detail. One server step (bw_event_confirm_as_gig, 264): the app no
 * longer reads the quote and then writes the date in two requests (an
 * acceptance landing between them left the gig at the old fee, and a second
 * write after the confirm could bring a cancelled date back or report a
 * failure after the confirm). Its answer must name this date, confirmed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (fn: string, args: unknown) => rpc(fn, args), from: (t: string) => from(t) },
  getSafeUser: async () => ({ data: { user: null } }),
}));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { confirmQuoteEventAsGig, isOpenOfferError, unconfirmQuoteEvent } from '../quotes';

// 2.0: one read before it (a quote the client accepted for this date gives the gig its place,
// quoteChangedNotTold.test). None here; a write of any kind fails the test.
const reads = () => {
  const q: Record<string, unknown> = { limit: async () => ({ data: [], error: null }) };
  for (const m of ['select', 'eq']) q[m] = () => q;
  for (const m of ['update', 'insert', 'upsert', 'delete']) q[m] = () => { throw new Error('nothing is written from the app'); };
  return q;
};
beforeEach(() => {
  rpc.mockReset();
  from.mockReset().mockImplementation(reads);
});

describe('Confirm as Gig from Event Detail (Codex delta 12-17 H8)', () => {
  it('is one server call, and nothing else touches the date or the quote', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e1', confirmed: true, event_type: 'wedding', quote_id: 'q1' }, error: null });
    const r = await confirmQuoteEventAsGig({ eventId: 'e1' });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('bw_event_confirm_as_gig', { p_event_id: 'e1' });
    expect(r.eventType).toBe('wedding');
  });

  // Codex loop r3 #6: already a gig (another device confirmed or played it): nothing to undo.
  it('says whether this call made the gig (no Undo for one made elsewhere)', async () => {
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', confirmed: true, event_type: 'gig', changed: false }, error: null });
    expect((await confirmQuoteEventAsGig({ eventId: 'e1' })).changed).toBe(false);
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', confirmed: true, event_type: 'gig', changed: true }, error: null });
    expect((await confirmQuoteEventAsGig({ eventId: 'e1' })).changed).toBe(true);
  });

  it('a date the server did not confirm (cancelled meanwhile) is an error, not a gig', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e1', confirmed: false, event_type: 'gig' }, error: null });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1' })).rejects.toThrow();
  });

  it('an answer about another date is an error', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e2', confirmed: true, event_type: 'gig' }, error: null });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1' })).rejects.toThrow();
  });

  it('a failed call throws before anything else', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1' })).rejects.toThrow('offline');
  });

  // r3 #3: the client can still choose a price: the server refuses (BWQ10), the app says why.
  it('an offer the client can still choose from is told apart', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'BWQ10', message: 'The client can still choose an option on their page' } });
    const err = await confirmQuoteEventAsGig({ eventId: 'e1' }).catch((e) => e);
    expect(isOpenOfferError(err)).toBe(true);
    expect(isOpenOfferError(new Error('offline'))).toBe(false);
  });
});

// Run-4 #4: Undo is one server step too (bw_event_unconfirm_gig, 264), which
// keeps a quote the client accepted; the app no longer writes the date and then
// each quote in separate requests.
describe('Undo after Confirm as Gig (run-4 #4)', () => {
  it('is one server call that says whether anything was undone', async () => {
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', undone: true }, error: null });
    expect(await unconfirmQuoteEvent({ eventId: 'e1' })).toBe(true);
    expect(rpc).toHaveBeenCalledWith('bw_event_unconfirm_gig', { p_event_id: 'e1' });
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', undone: false }, error: null });
    expect(await unconfirmQuoteEvent({ eventId: 'e1' })).toBe(false);
  });

  it('the app\'s Undo goes through it, with no writes of its own', () => {
    const src = appSource;
    const start = src.indexOf('const handleRevertQuote = async');
    const body = src.slice(start, src.indexOf('setSaveToast', start));
    expect(start).toBeGreaterThan(0);
    expect(body).toContain('unconfirmQuoteEvent(');
    expect(body).not.toMatch(/\.from\('(events|quotes)'\)/);
  });
});

// Codex r7 #6 #7: the toast's Undo carries its own confirm's record; "Revert to quote" carries none.
describe('Undo of this confirm only (r7 #6 #7)', () => {
  it('the confirm hands back its record, and Undo passes it to the server', async () => {
    const undo = { event_status: 'tentative', at: '2026-12-17T20:00:00.123456+00:00', quotes: [{ id: 'q1', status: 'declined' }] };
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', confirmed: true, event_type: 'gig', changed: true, undo }, error: null });
    const r = await confirmQuoteEventAsGig({ eventId: 'e1' });
    expect(r.undo).toEqual(undo);
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', undone: true }, error: null });
    await unconfirmQuoteEvent({ eventId: 'e1' }, r.undo);
    expect(rpc).toHaveBeenLastCalledWith('bw_event_unconfirm_gig', { p_event_id: 'e1', p_undo: undo });
    rpc.mockResolvedValueOnce({ data: { event_id: 'e1', undone: true }, error: null });
    await unconfirmQuoteEvent({ eventId: 'e1' });
    expect(rpc).toHaveBeenLastCalledWith('bw_event_unconfirm_gig', { p_event_id: 'e1' });
  });

  it("the app's toast Undo passes the confirm's record", () => {
    expect(appSource).toMatch(/onClick: \(\) => handleRevertQuote\(ev, undo\)/);
    expect(appSource).toMatch(/unconfirmQuoteEvent\(\{ eventId: ev\.eventId \}, undo\)/);
  });

  // Codex r8 #4: refused (answered or changed since the confirm): the toast says so instead of a silent nothing.
  it('a refused Undo says the quote changed meanwhile', () => {
    const at = appSource.indexOf('const handleRevertQuote');
    const body = appSource.slice(at, appSource.indexOf('setSelectedEvent(', at));
    // 12-20 #161: without an Undo record (Event Detail's own revert) the server's reason is said instead.
    expect(body).toMatch(/message: undo\s*\? t\('This quote changed meanwhile \(another client, or another admin\)\. Close this and open the quote again\.'\)\s*: revertRefusalText\(/);
  });
});

