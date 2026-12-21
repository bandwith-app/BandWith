/**
 * 12-20 #160: "Quote Q-2026-0004 saved" was said when the date hold or its
 * lineup had been refused. Now the message names what is missing, and Try
 * again redoes only that step.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const createEvent = vi.fn();
const saveEventLineup = vi.fn();
const quoteUpdate = vi.fn();
const eventDelete = vi.fn();
const eventUpdate = vi.fn();
const held = { id: null as string | null };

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
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { converted_to_event_id: held.id }, error: null }) }) }),
      delete: () => ({ eq: async (_c: string, id: string) => eventDelete(table, id) }),
    }),
  },
}));
vi.mock('@/lib/services/events', () => ({ createEvent: (e: unknown) => createEvent(e) }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ saveEventLineup: (id: string, rows: unknown) => saveEventLineup(id, rows) }));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { savedQuoteMessage, retryQuoteHold } from '../quoteSaveSteps';
import { holdEventId, markQuoteHoldFailed, quoteHoldFailed } from '../quoteHoldFailed';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? `{${n}}`));
const hold = { event: { band_id: 'b1', title: 'Year-End Gala', status: 'tentative' }, lineup: [{ user_id: 'u2', status: 'pending' }] as any };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  held.id = null;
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
    expect(body).toMatch(/const \{ error: lineupErr \} = await saveEventLineup/);
    expect(body).toContain("hold.miss = 'date'");
    expect(body).toContain('savedQuoteMessage(savedQuote.quote_number, hold.miss, t)');
    expect(body).not.toContain("t('Quote {number} saved', { number: savedQuote.quote_number })");
  });
});
