/**
 * Codex round 4 on #293 (AuthenticatedApp.tsx:2882): a musician replaced in
 * the calendar's quote editor stayed on the tentative gig, so confirming
 * the quote confirmed the old lineup. saveQuoteLineup saves the quote's
 * lineup and the gig's in one transaction (bw_quote_save_lineup, 185).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (n: string, a: unknown) => rpc(n, a), from: vi.fn() }, getSafeUser: vi.fn() }));

import { saveQuoteLineup, changedQuoteLineup, quoteLineupKey, saveQuoteWithLineup, isLineupChangedError, isQuoteMovedError } from '../quotes';
import AuthenticatedAppSrc from '@/app/AuthenticatedApp.tsx?raw';
import QuotesExpandedSrc from '@/app/components/dashboard/expanded/QuotesExpanded.tsx?raw';

const QUOTE = '22222222-2222-4222-8222-222222222222';
const EVENT = '33333333-3333-4333-8333-333333333333';
const MAYA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const lineup = [
  { user_id: MAYA, name: 'Maya Brooks', instrument: 'Bass', fee: 350, is_external: false, is_available: true },
  { user_id: null, name: 'Leo Park', instrument: 'Drums', fee: 275.005, is_external: true, is_available: true },
];

beforeEach(() => rpc.mockReset());

describe('saveQuoteLineup', () => {
  it('one call saves the quote’s lineup and the gig on hold', async () => {
    rpc.mockResolvedValue({ data: { musicians: [{ id: 'm1', ...lineup[0] }], event_id: EVENT, synced: true, confirmed: false }, error: null });
    const r = await saveQuoteLineup(QUOTE, lineup as any);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toBe('bw_quote_save_lineup');
    expect(rpc.mock.calls[0][1].p_musicians[1].fee).toBe(275.01);
    expect(r).toEqual({ data: { musicians: [{ id: 'm1', ...lineup[0] }], eventId: EVENT, synced: true, confirmed: false }, error: null });
  });
  it('the gig was confirmed meanwhile: says so, the quote’s lineup is saved', async () => {
    rpc.mockResolvedValue({ data: { musicians: [], event_id: EVENT, synced: false, confirmed: true }, error: null });
    expect((await saveQuoteLineup(QUOTE, [])).data).toMatchObject({ synced: false, confirmed: true });
  });
  it('a database before round 4: the quote’s lineup alone (the caller syncs the gig as before)', async () => {
    rpc
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_quote_save_lineup' } })
      .mockResolvedValueOnce({ data: [{ id: 'm1', ...lineup[0] }], error: null });
    const r = await saveQuoteLineup(QUOTE, [lineup[0]] as any);
    expect(rpc.mock.calls[1][0]).toBe('bw_quote_save_musicians');
    expect(r.data).toMatchObject({ synced: false, confirmed: false, eventId: null });
    expect(r.data?.musicians).toHaveLength(1);
  });
  it('a refused lineup: an error, nothing to show as saved', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'Every musician needs a name and a valid fee' } });
    const r = await saveQuoteLineup(QUOTE, lineup as any);
    expect(r.data).toBeNull();
    expect(r.error?.message).toMatch(/valid fee/);
  });
});

describe('both quote editors save the lineup with the gig on hold', () => {
  // Round 6 (Claude review r8): with the quote, in one call (saveQuoteWithLineup).
  it('the calendar’s quote editor (AuthenticatedApp) and Quotes save the quote and a changed lineup together', () => {
    const linked = AuthenticatedAppSrc.slice(AuthenticatedAppSrc.indexOf('const handleLinkedQuoteSave'));
    const body = linked.slice(0, 4000);
    expect(body).toMatch(/changedQuoteLineup\(q\.musicians, editing\.quote\.musicians\)/);
    expect(body).toMatch(/\? await saveQuoteWithLineup\(editing\.quote\.id, updates, lineupEdit, editing\.quote\.updatedAt\)/);
    expect(body).not.toMatch(/saveQuoteLineup\(/);
    // The lineup edit is known before anything is written.
    expect(body.indexOf('changedQuoteLineup(')).toBeLessThan(body.indexOf('updateQuoteDB('));
    // Refused: reloaded, the wizard opened again on it.
    expect(body).toMatch(/isLineupChangedError\(error\)[\s\S]{0,400}getQuoteDB\(editing\.quote\.id\)[\s\S]{0,700}setLinkedQuoteWizardKey/);
    // r9: not reloaded: the wizard closes and the notice says the quote could not be reloaded.
    expect(body).toMatch(/if \(!fresh\.data\) \{[\s\S]{0,200}setEditingLinkedQuote\(null\);[\s\S]{0,240}could not be reloaded/);
    expect(AuthenticatedAppSrc).toMatch(/key=\{`linked-quote-wizard-\$\{editingLinkedQuote\.quote\.id\}-\$\{linkedQuoteWizardKey\}`\}/);
    expect(QuotesExpandedSrc).toMatch(/changedQuoteLineup\(quoteData\.musicians, baseline\.musicians\)/);
    expect(QuotesExpandedSrc).toMatch(/\? await saveQuoteWithLineup\(existing\.id, updates, lineupEdit, baseline\.updatedAt\)/);
    expect(QuotesExpandedSrc).not.toMatch(/saveQuoteLineup\(/);
  });
});

// Review 12-20 #2: the calendar stays beside its quote editor (iPad, Duo): Edit
// on another quote's event replaced the open quote, edits and all.
describe('the calendar quote editor and another quote (review #2)', () => {
  it('asks first; the same quote leaves the editor as it is', () => {
    const open = AuthenticatedAppSrc.slice(AuthenticatedAppSrc.indexOf("if (evType === 'quote' && selectedEvent.eventId)"));
    const body = open.slice(0, open.indexOf('let memberUserIds'));
    expect(body).toMatch(/if \(!editingLinkedQuote\) setEditingLinkedQuote\(next\);\s*else if \(editingLinkedQuote\.quote\.id !== next\.quote\.id\) setLinkedQuoteAsk\(next\);/);
    expect(AuthenticatedAppSrc).toMatch(/open=\{!!linkedQuoteAsk\}[\s\S]{0,600}onDiscard=\{\(\) => \{[\s\S]{0,60}linkedQuoteDiscardRef\.current\?\.\(\);[\s\S]{0,80}setEditingLinkedQuote\(next\)/);
  });
});

// Review 12-20 #7: the calendar's quote editor handed another quote's id
// refused the save without a word; now it says so and closes, as when the
// quote could not be reloaded.
describe('the calendar quote editor and another quote id (review #7)', () => {
  it('says so and closes the editor', () => {
    const linked = AuthenticatedAppSrc.slice(AuthenticatedAppSrc.indexOf('const handleLinkedQuoteSave'));
    const guard = linked.slice(linked.indexOf('q.id !== editing.quote.id'), linked.indexOf('quoteSaveRunningRef.current = true'));
    expect(guard).toMatch(/setEditingLinkedQuote\(null\)/);
    expect(guard).toMatch(/setSaveToast\(\{ message: t\('[^']+'\), type: 'error' \}\)/);
  });
});

// Codex round 5 on #293 (QuotesExpanded.tsx:253): a venue-only save sent the
// lineup the wizard opened with, bringing back a musician another admin had
// removed meanwhile, with the old fees.
describe('round 5: the lineup is saved only when it changed, checked against the one opened', () => {
  const opened = [
    { id: 'a', userId: MAYA, name: 'Maya Brooks', instrument: 'Bass', fee: 300 },
    { id: 'b', name: 'Leo Park', instrument: 'Drums', fee: 275, isExternal: true },
  ] as any[];
  it('unchanged (any order, fee to the cent): nothing to save', () => {
    const edited = [{ ...opened[1], fee: 275.001 }, { ...opened[0], instrument: ' bass ' }] as any[];
    expect(quoteLineupKey(edited)).toBe(quoteLineupKey(opened));
    expect(changedQuoteLineup(edited, opened)).toBeNull();
    expect(changedQuoteLineup(undefined, opened)).toBeNull();
  });
  it('changed: the new lineup and the one opened, for the server to check', () => {
    const r = changedQuoteLineup([opened[0]], opened);
    expect(r?.musicians).toEqual([expect.objectContaining({ name: 'Maya Brooks', fee: 300 })]);
    expect(r?.base).toHaveLength(2);
  });
  it('the lineup opened is not known: saved without a check, as before', () => {
    expect(changedQuoteLineup([opened[0]], undefined)?.base).toBeNull();
  });
  it('the RPC gets the lineup opened as p_base; without one, no p_base', async () => {
    rpc.mockResolvedValue({ data: { musicians: [], event_id: null, synced: false, confirmed: false }, error: null });
    await saveQuoteLineup(QUOTE, [lineup[0]] as any, lineup as any);
    expect(rpc.mock.calls[0][1].p_base).toHaveLength(2);
    expect(rpc.mock.calls[0][1].p_base[1].fee).toBe(275.01);
    await saveQuoteLineup(QUOTE, [lineup[0]] as any);
    expect('p_base' in rpc.mock.calls[1][1]).toBe(false);
  });
  it('a lineup changed meanwhile: the server’s refusal is the error', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '40001', message: 'Someone else changed this quote’s lineup while it was open. Close it and open it again: the lineup was not saved.' } });
    const r = await saveQuoteLineup(QUOTE, [lineup[0]] as any, lineup as any);
    expect(r.data).toBeNull();
    expect(r.error?.message).toMatch(/lineup while it was open/);
  });
});

// Claude review r8 of #293: the quote was written before the lineup's base
// was checked, so a stale editor's fee for a removed musician stayed in the
// total. One RPC now takes both and refuses both.
describe('round 6: saveQuoteWithLineup', () => {
  const opened = [
    { user_id: MAYA, name: 'Sam Ortiz', instrument: 'Drums', fee: 200, is_external: false, is_available: true },
    { user_id: null, name: 'Jo Kim', instrument: 'Guitar', fee: 150, is_external: true, is_available: true },
  ];
  const edit = { musicians: [opened[0], { ...opened[1], fee: 180 }], base: opened };
  it('one call: the quote’s columns, the lineup and the lineup it opened with', async () => {
    rpc.mockResolvedValue({ data: { quote: { id: QUOTE, base_fee: 380 }, lineup: { musicians: [], event_id: EVENT, synced: true, confirmed: false } }, error: null });
    const r = await saveQuoteWithLineup(QUOTE, { base_fee: 380 } as any, edit as any);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][0]).toBe('bw_quote_save_with_lineup');
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_quote_id: QUOTE, p_updates: { base_fee: 380 } });
    expect(rpc.mock.calls[0][1].p_musicians[1].fee).toBe(180);
    expect(rpc.mock.calls[0][1].p_base[1].fee).toBe(150);
    expect(r).toMatchObject({ data: { base_fee: 380 }, lineup: { eventId: EVENT, synced: true }, error: null });
  });
  it('the lineup changed meanwhile: an error that keeps the code and hint, nothing saved', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '40001', hint: 'BW_LINEUP_CHANGED', message: 'Someone else changed this quote’s lineup while it was open.' } });
    const r = await saveQuoteWithLineup(QUOTE, { base_fee: 380 } as any, edit as any);
    expect(r.data).toBeNull();
    expect(isLineupChangedError(r.error)).toBe(true);
    expect((r.error as any).code).toBe('40001');
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('over the version that was open: checked and saved in one call (342), and another version is refused', async () => {
    rpc.mockResolvedValueOnce({ data: { quote: { id: QUOTE, base_fee: 380 }, lineup: { musicians: [] } }, error: null });
    const r = await saveQuoteWithLineup(QUOTE, { base_fee: 380 } as any, edit as any, '2026-12-26T15:00:00.123456+00:00');
    expect(rpc.mock.calls.map((c: any[]) => c[0])).toEqual(['bw_quote_save_current']);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_quote_id: QUOTE, p_read_at: '2026-12-26T15:00:00.123456+00:00', p_updates: { base_fee: 380 } });
    expect(r).toMatchObject({ data: { base_fee: 380 }, error: null });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '40001', hint: 'BW_QUOTE_MOVED', message: 'This quote was changed while it was open' } });
    const moved = await saveQuoteWithLineup(QUOTE, { base_fee: 380 } as any, edit as any, '2026-12-26T15:00:00Z');
    expect([moved.data, isQuoteMovedError(moved.error), isLineupChangedError(moved.error)]).toEqual([null, true, false]);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
  it('no quote to save on (deleted, or no longer mine): the editor is told to look again, never a bare error', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0002', message: 'Quote not found or you do not have permission to update it' } });
    expect(isQuoteMovedError((await saveQuoteWithLineup(QUOTE, {}, edit as any, 'v1')).error)).toBe(true);
  });
  it('a database before 342: the version is read just before 185’s call', async () => {
    const { supabase } = await import('@/lib/supabase');
    const at = (updated_at: string) => (supabase.from as any).mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { updated_at }, error: null }) }) }) });
    const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_quote_save_current' } };
    at('v1');
    rpc.mockResolvedValueOnce(missing).mockResolvedValueOnce({ data: { quote: { id: QUOTE }, lineup: {} }, error: null });
    expect((await saveQuoteWithLineup(QUOTE, {}, edit as any, 'v1')).error).toBeNull();
    expect(rpc.mock.calls.map((c: any[]) => c[0])).toEqual(['bw_quote_save_current', 'bw_quote_save_with_lineup']);
    at('v2');
    rpc.mockResolvedValueOnce(missing);
    expect(isQuoteMovedError((await saveQuoteWithLineup(QUOTE, {}, edit as any, 'v1')).error)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(3);
  });
  it('a database without it: the two calls of round 5', async () => {
    rpc
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.bw_quote_save_with_lineup' } })
      .mockResolvedValueOnce({ data: { musicians: [], event_id: null, synced: false, confirmed: false }, error: null });
    const update = vi.fn(() => ({ eq: () => ({ select: () => ({ single: async () => ({ data: { id: QUOTE }, error: null }) }) }) }));
    const { supabase } = await import('@/lib/supabase');
    (supabase.from as any).mockReturnValue({ update });
    const r = await saveQuoteWithLineup(QUOTE, { base_fee: 380 } as any, edit as any);
    expect(update).toHaveBeenCalledWith({ base_fee: 380 });
    expect(rpc.mock.calls[1][0]).toBe('bw_quote_save_lineup');
    expect(r.error).toBeNull();
    expect(r.lineup).toMatchObject({ synced: false });
  });
});

// Codex round 6 (quotes.ts:1178): the lineup's key names who, by profile.
describe('round 6: the lineup key includes the profile', () => {
  const SAM2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  it('two Sam Ortiz on drums at $250 are two lineups when they are two people', () => {
    const a = [{ id: 'x', userId: MAYA, name: 'Sam Ortiz', instrument: 'Drums', fee: 250 }] as any[];
    const b = [{ id: 'x', userId: SAM2, name: 'Sam Ortiz', instrument: 'Drums', fee: 250 }] as any[];
    expect(quoteLineupKey(a)).not.toBe(quoteLineupKey(b));
    expect(changedQuoteLineup(b, a)).not.toBeNull();
    // An outside musician has no profile: the same as before.
    const c = [{ id: 'x', name: 'Sam Ortiz', instrument: 'Drums', fee: 250, userId: 'not-a-uuid' }] as any[];
    expect(quoteLineupKey(c)).toBe(quoteLineupKey([{ ...c[0], userId: undefined }] as any[]));
  });
});
