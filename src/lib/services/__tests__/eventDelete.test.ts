/**
 * Dec 20 feedback #114: deleting a date that is still a quote deletes its
 * quote too. When that part fails (an error, or 0 rows deleted) the date is
 * gone but the quote is still in Quotes: the caller is told which one, so the
 * app can say so and offer Try again / Open the quote, never "Event deleted".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Answer = { data: unknown; error: unknown };
const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
/** Answers per "<table>.<op>", in order; the last one repeats. */
const answers: Record<string, Answer[]> = {};
const answer = (key: string): Answer => {
  const list = answers[key] ?? [];
  return (list.length > 1 ? list.shift() : list[0]) ?? { data: [], error: null };
};

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let op = 'select';
    const chain: any = {
      select: (...a: unknown[]) => { calls.push({ table, op: op === 'select' ? 'select' : `${op}.select`, args: a }); return chain; },
      delete: () => { op = 'delete'; calls.push({ table, op, args: [] }); return chain; },
      update: (v: unknown) => { op = 'update'; calls.push({ table, op, args: [v] }); return chain; },
      eq: (...a: unknown[]) => { calls.push({ table, op: 'eq', args: a }); return chain; },
      in: (...a: unknown[]) => { calls.push({ table, op: 'in', args: a }); return chain; },
      or: (...a: unknown[]) => { calls.push({ table, op: 'or', args: a }); return chain; },
      limit: () => chain,
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answer(`${table}.${op}`)).then(res, rej),
    };
    return chain;
  };
  return { supabase: { from: (table: string) => builder(table) } };
});
vi.mock('../songs', () => ({ deleteSetlist: vi.fn(async () => ({ error: null })) }));

import { deleteBandEvent, deleteLinkedQuotes } from '../eventDelete';
import { onChatsGone } from '@/lib/chatsGone';

const QUOTE_EVENT = { eventId: 'ev-1', status: 'QUOTE', quoteId: null, setlistId: null };

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  answers['events.delete'] = [{ data: [{ id: 'ev-1' }], error: null }];
  // The quote that holds the date, found before the date goes (its link is cleared with it).
  answers['quotes.select'] = [{ data: [{ id: 'q-9' }], error: null }];
});

describe('deleteBandEvent (#114)', () => {
  it('says that the chat of the event went with it; not when nothing was deleted', async () => {
    const gone: unknown[] = [];
    const off = onChatsGone((g) => gone.push(g));
    await deleteBandEvent({ ...QUOTE_EVENT, status: 'CONFIRMED' });
    expect(gone).toEqual([{ eventIds: ['ev-1'] }]);
    answers['events.delete'] = [{ data: [], error: null }];
    await expect(deleteBandEvent({ ...QUOTE_EVENT, status: 'CONFIRMED' })).rejects.toThrow();
    expect(gone).toHaveLength(1);
    off();
  });

  it('a quote event: its quote is found first, then deleted with it', async () => {
    answers['quotes.delete'] = [{ data: [{ id: 'q-9' }], error: null }];
    const r = await deleteBandEvent(QUOTE_EVENT);
    expect(r).toEqual({ quoteLeft: null });
    const order = calls.filter((c) => c.op === 'select' || c.op === 'delete').map((c) => `${c.table}.${c.op}`);
    expect(order.indexOf('quotes.select')).toBeLessThan(order.indexOf('events.delete'));
    expect(calls).toContainEqual({ table: 'quotes', op: 'in', args: ['id', ['q-9']] });
  });

  it('the quote delete fails: the date is gone, and the quote left is named', async () => {
    answers['quotes.delete'] = [{ data: null, error: { message: 'permission denied for table quotes' } }];
    expect(await deleteBandEvent(QUOTE_EVENT)).toEqual({ quoteLeft: 'q-9' });
  });

  it('the quote delete deletes nothing (0 rows): the quote left is named', async () => {
    answers['quotes.delete'] = [{ data: [], error: null }];
    expect(await deleteBandEvent(QUOTE_EVENT)).toEqual({ quoteLeft: 'q-9' });
  });

  it('a refused date delete throws, and no quote is touched', async () => {
    answers['events.delete'] = [{ data: [], error: null }];
    await expect(deleteBandEvent(QUOTE_EVENT)).rejects.toThrow();
    expect(calls.some((c) => c.table === 'quotes' && c.op === 'delete')).toBe(false);
  });

  it('Try again deletes the quotes still there and says which are left', async () => {
    answers['quotes.delete'] = [{ data: [{ id: 'q-9' }], error: null }];
    expect(await deleteLinkedQuotes(['q-9'])).toEqual([]);
    answers['quotes.delete'] = [{ data: [], error: null }];
    expect(await deleteLinkedQuotes(['q-9'])).toEqual(['q-9']);
  });
});

describe('deleteBandEvent: a gig is never deleted as a quote (review B1, M3)', () => {
  it('a stale QUOTE status on a gig that is cancelled or confirmed in the database: its quote is kept', async () => {
    for (const status of ['cancelled', 'confirmed', 'completed']) {
      calls.length = 0;
      answers['events.select'] = [{ data: [{ status }], error: null }];
      answers['quotes.delete'] = [{ data: [{ id: 'q-9' }], error: null }];
      const r = await deleteBandEvent({ eventId: 'ev-1', status: 'QUOTE', quoteId: 'q-9', setlistId: null });
      expect(r).toEqual({ quoteLeft: null });
      expect(calls.some((c) => c.table === 'quotes' && c.op === 'delete')).toBe(false);
      expect(calls.some((c) => c.table === 'events' && c.op === 'delete')).toBe(true);
    }
  });

  it('M3: the quote read fails: nothing is deleted, the date stays, the caller gets an error', async () => {
    answers['quotes.select'] = [{ data: null, error: { message: 'timeout' } }];
    await expect(deleteBandEvent(QUOTE_EVENT)).rejects.toBeTruthy();
    expect(calls.some((c) => c.table === 'events' && c.op === 'delete')).toBe(false);
  });
});

describe('deleteBandEvent: a failed status read (re-review L1)', () => {
  it('a QUOTE on screen whose database status cannot be read: nothing is deleted', async () => {
    answers['events.select'] = [{ data: null, error: { message: 'timeout' } }];
    answers['quotes.delete'] = [{ data: [{ id: 'q-9' }], error: null }];
    await expect(deleteBandEvent({ eventId: 'ev-1', status: 'QUOTE', quoteId: 'q-9', setlistId: null })).rejects.toBeTruthy();
    expect(calls.some((c) => c.op === 'delete')).toBe(false);
  });
});
