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

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (v: unknown) => ({ eq: (_c: string, id: string) => ({ select: async () => quoteUpdate(table, v, id) }) }),
      delete: () => ({ eq: async (_c: string, id: string) => eventDelete(table, id) }),
    }),
  },
}));
vi.mock('@/lib/services/events', () => ({ createEvent: (e: unknown) => createEvent(e) }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ saveEventLineup: (id: string, rows: unknown) => saveEventLineup(id, rows) }));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { savedQuoteMessage, retryQuoteHold } from '../quoteSaveSteps';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? `{${n}}`));
const hold = { event: { band_id: 'b1', title: 'Year-End Gala', status: 'tentative' }, lineup: [{ user_id: 'u2', status: 'pending' }] as any };

beforeEach(() => {
  vi.clearAllMocks();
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
