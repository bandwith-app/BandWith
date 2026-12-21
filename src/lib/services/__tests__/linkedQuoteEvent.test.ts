/**
 * Urgent 12-20 #73, third review of 5363f52c3 (LOW 2): a quote edited from
 * its event moved the gig's day and start time even when another admin had
 * confirmed it meanwhile (gigConfirmed only knew when the lineup changed),
 * and 258 then asked everyone again. The day and start time follow the
 * quote only while the gig is still on hold. Made-up band (New York).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const db: { events: Row[] } = { events: [] };

vi.mock('@/lib/supabase', () => {
  const from = (table: 'events') => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    const b: Record<string, any> = {};
    b.update = (p: Row) => ((patch = p), b);
    b.select = () => b;
    b.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), b);
    b.single = () => b;
    b.maybeSingle = () => b;
    b.then = (ok: (v: unknown) => unknown) => {
      const hit = db[table].filter((r) => filters.every((f) => f(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      return Promise.resolve({ data: hit[0] ? { ...hit[0] } : null, error: null }).then(ok);
    };
    return b;
  };
  return { supabase: { from } };
});

import { updateLinkedQuoteEvent } from '../linkedQuoteEvent';

const ev = (status: string): Row => ({
  id: 'evt-1', status, title: 'Gala', event_date: '2099-06-12', start_time: '20:00', end_time: '23:00', fee: 2000,
});
const fields = { title: 'Gala at Pier 17', end_time: '23:30', fee: 2400 };
const when = { event_date: '2099-06-13', start_time: null };

beforeEach(() => {
  db.events = [];
});

describe('a quote edited from its event', () => {
  it('a gig still on hold follows the quote: day, time and the rest', async () => {
    db.events = [ev('tentative')];
    const { error } = await updateLinkedQuoteEvent('evt-1', fields, when);
    expect(error).toBeNull();
    expect(db.events[0]).toMatchObject({ ...fields, ...when, status: 'tentative' });
  });

  it('a gig confirmed meanwhile keeps its day and start time; the rest follows', async () => {
    db.events = [ev('confirmed')];
    const { error } = await updateLinkedQuoteEvent('evt-1', fields, when);
    expect(error).toBeNull();
    expect(db.events[0]).toMatchObject({ ...fields, event_date: '2099-06-12', start_time: '20:00', status: 'confirmed' });
  });
});
