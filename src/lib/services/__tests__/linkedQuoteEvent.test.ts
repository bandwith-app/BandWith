/**
 * Urgent 12-20 #73, a quote edited from its event (linkedQuoteEvent.ts).
 * Third review of 5363f52c3 (LOW 2): the day and start time follow the quote
 * only while the gig is still a hold; one confirmed meanwhile keeps them
 * (258 would ask everyone again). Fourth review of 838eae09f:
 * - MEDIUM 1: a hold is every status bw_event_is_quote (111) counts as one:
 *   not confirmed or completed ('tentative', 'quoted', 'quote', none...);
 * - MEDIUM 2: the caller learns whether the gig moved, and whether it kept a
 *   day or time other than the quote's (said to the user);
 * - LOW 4: one edit is one write (the change-notify trigger fires once).
 * Made-up band (New York).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const db: { events: Row[] } = { events: [] };
const writes: Row[] = [];

/** PostgREST's or=(...) for what the module sends: col.is.null, col.not.in.(a,b), col.eq.x. */
const orPred = (expr: string) => {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of expr) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) (parts.push(cur), (cur = ''));
    else cur += ch;
  }
  parts.push(cur);
  const preds = parts.map((p) => {
    const [col, a, b, ...rest] = p.split('.');
    if (a === 'is' && b === 'null') return (r: Row) => r[col] == null;
    if (a === 'not' && b === 'in') {
      const list = rest.join('.').replace(/^\(|\)$/g, '').split(',');
      return (r: Row) => r[col] != null && !list.includes(r[col]);
    }
    if (a === 'eq') return (r: Row) => String(r[col]) === [b, ...rest].join('.');
    throw new Error(`unexpected filter ${p}`);
  });
  return (r: Row) => preds.some((f) => f(r));
};

vi.mock('@/lib/supabase', () => {
  const from = (table: 'events') => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let single = false;
    const b: Record<string, any> = {};
    b.update = (p: Row) => ((patch = p), b);
    b.select = () => b;
    b.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), b);
    b.or = (expr: string) => (filters.push(orPred(expr)), b);
    b.single = () => ((single = true), b);
    b.maybeSingle = () => ((single = true), b);
    b.then = (ok: (v: unknown) => unknown) => {
      const hit = db[table].filter((r) => filters.every((f) => f(r)));
      if (patch && hit.length) (writes.push(patch), hit.forEach((r) => Object.assign(r, patch)));
      const rows = hit.map((r) => ({ ...r }));
      const data = single ? rows[0] ?? null : rows;
      const error = single && !rows[0] ? { message: 'no row' } : null;
      return Promise.resolve({ data, error }).then(ok);
    };
    return b;
  };
  const rpc = async () => ({ data: db.events.map((e) => ({ event_id: e.id, private: { client_email: e.client_email, client_phone: e.client_phone, client_company: e.client_company } })), error: null });
  return { supabase: { from, rpc }, getSafeUser: vi.fn() };
});

import { updateLinkedQuoteEvent } from '../linkedQuoteEvent';
import { gigScheduleConflict } from '../quoteLinks';

const ev = (status: string | null): Row => ({
  id: 'evt-1', status, title: 'Gala', event_date: '2099-06-12', start_time: '20:00:00', end_time: '23:00:00', fee: 2000,
});
const fields = { title: 'Gala at Pier 17', fee: 2400, client_name: 'Northwind' };
const when = { event_date: '2099-06-13', start_time: null, end_time: '23:30' };

beforeEach(() => {
  db.events = [];
  writes.length = 0;
});

describe('a quote edited from its event', () => {
  const anna = { clientEmail: 'anna@example.com', clientPhone: '212 555 0101', clientCompany: 'Cole Events' };
  for (const status of ['tentative', 'confirmed']) {
    it(`Anna's quote goes to Bob on a ${status} gig: nothing of Anna's stays, what was typed stays`, async () => {
      db.events = [{ ...ev(status), client_email: 'anna@example.com', client_phone: '917 555 0199', client_company: 'Cole Events' }];
      await updateLinkedQuoteEvent('evt-1', { ...fields, client_name: 'Bob Diaz' }, when, { quoteId: 'q1', now: { clientEmail: '' }, before: anna });
      expect(db.events[0]).toMatchObject({ client_name: 'Bob Diaz', client_email: null, client_phone: '917 555 0199', client_company: null });
      expect(writes).toHaveLength(1);
    });
  }

  for (const status of ['tentative', 'quoted', 'quote', null]) {
    it(`a hold (${status ?? 'no status'}) follows the quote in one write: day, times and the rest`, async () => {
      db.events = [ev(status)];
      const r = await updateLinkedQuoteEvent('evt-1', fields, when);
      expect(r).toEqual({ error: null, moved: true, heldBack: false });
      expect(db.events[0]).toMatchObject({ ...fields, ...when, status });
      expect(writes).toHaveLength(1);
    });
  }

  for (const status of ['confirmed', 'completed']) {
    it(`a gig ${status} meanwhile keeps its day and times, says so, in one write; the rest follows`, async () => {
      db.events = [ev(status)];
      const r = await updateLinkedQuoteEvent('evt-1', fields, when);
      expect(r).toEqual({ error: null, moved: false, heldBack: true });
      expect(db.events[0]).toMatchObject({ ...fields, event_date: '2099-06-12', start_time: '20:00:00', end_time: '23:00:00', status });
      expect(writes).toHaveLength(1);
      expect(writes[0]).not.toHaveProperty('event_date');
      expect(writes[0]).not.toHaveProperty('start_time');
      expect(writes[0]).not.toHaveProperty('end_time');
    });
  }

  it('a confirmed gig already on the quote’s day and times: nothing to say', async () => {
    db.events = [ev('confirmed')];
    const r = await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: '20:00', end_time: '23:00' });
    expect(r).toEqual({ error: null, moved: false, heldBack: false });
  });

  // Fifth review (LOW 1): only what the quote sets is compared, as
  // gigScheduleConflict does (quoteLinks.ts), so a quote with no time is no
  // difference and the publish it allows is not called held back.
  it('a quote with no time on a gig confirmed at 20:00: nothing held back, nothing to say', async () => {
    db.events = [ev('confirmed')];
    const r = await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: null, end_time: null });
    expect(r).toEqual({ error: null, moved: false, heldBack: false });
    expect(linkedQuoteSaveToast({ eventError: null, lineupKept: false, heldBack: r.heldBack }, t)).toEqual({ message: 'Quote updated', type: 'success' });
  });
  it('a quote with a start but no end: only the start is compared', async () => {
    db.events = [ev('confirmed')];
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: '20:00', end_time: null })).heldBack).toBe(false);
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: '21:00', end_time: null })).heldBack).toBe(true);
  });
  it('a quote with an end but no start: only the end is compared', async () => {
    db.events = [ev('confirmed')];
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: null, end_time: '23:00' })).heldBack).toBe(false);
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: null, end_time: '23:30' })).heldBack).toBe(true);
  });
  // Final audit 12-20 (LOW): the gig's side too. A confirmed gig with no start
  // or end time is no difference, as gigScheduleConflict says (the client page
  // publishes), so "its day and time stay" is not said.
  it('a confirmed gig with no start or end time: nothing held back', async () => {
    db.events = [{ ...ev('confirmed'), start_time: null, end_time: null }];
    const r = await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: '20:30', end_time: '23:30' });
    expect(r).toEqual({ error: null, moved: false, heldBack: false });
    expect(gigScheduleConflict({ eventDate: '2099-06-12', eventTimeStart: '20:30', eventTimeEnd: '23:30' }, { date: '2099-06-12', start: null, end: null })).toBe(false);
  });
  it('a confirmed gig with a start but no end: only its start is compared', async () => {
    db.events = [{ ...ev('confirmed'), end_time: null }];
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: '20:00', end_time: '23:30' })).heldBack).toBe(false);
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-12', start_time: '21:00', end_time: '23:30' })).heldBack).toBe(true);
  });
  it('a confirmed gig with no date: the day is no difference', async () => {
    db.events = [{ ...ev('confirmed'), event_date: null }];
    expect((await updateLinkedQuoteEvent('evt-1', fields, { event_date: '2099-06-13', start_time: '20:00', end_time: '23:00' })).heldBack).toBe(false);
  });
});

// Fourth review (MEDIUM 2): what the user is told after the save.
import { linkedQuoteSaveToast } from '../linkedQuoteEvent';
import it_ from '@/lib/i18n/locales/it';
import es from '@/lib/i18n/locales/es';
import fr from '@/lib/i18n/locales/fr';
import de from '@/lib/i18n/locales/de';
import pt from '@/lib/i18n/locales/pt';

const t = (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));
const HELD = 'The gig was confirmed meanwhile: its day and time stay.';
const BOTH = 'The gig was confirmed meanwhile: the quote is saved; the gig’s lineup, day and time stay.';
const LINEUP = 'The gig was confirmed meanwhile: the quote is saved, the gig’s lineup was not changed.';

describe('the message after a quote edited from its event', () => {
  it('the client said yes meanwhile, and nothing they accepted changed: saved, and the day they did', () => {
    const done = { eventError: null, lineupKept: false, heldBack: false };
    expect(linkedQuoteSaveToast({ ...done, acceptedOn: '2027-04-12T15:00:00Z' }, t).message).toBe('Saved. The client accepted this quote on April 12.');
    expect(linkedQuoteSaveToast(done, t).message).toBe('Quote updated');
  });
  it('the gig kept its day and time: said so', () => {
    expect(linkedQuoteSaveToast({ eventError: null, lineupKept: false, heldBack: true }, t)).toEqual({ message: HELD, type: 'success' });
  });
  // Fifth review (LOW 2): one sentence, not the same opening twice.
  it('the lineup and the day both kept: one sentence says both', () => {
    const m = linkedQuoteSaveToast({ eventError: null, lineupKept: true, heldBack: true }, t).message;
    expect(m).toBe(BOTH);
    expect(m.split('confirmed meanwhile')).toHaveLength(2);
  });
  it('only the lineup kept: said so', () => {
    expect(linkedQuoteSaveToast({ eventError: null, lineupKept: true, heldBack: false }, t)).toEqual({ message: LINEUP, type: 'success' });
  });
  it('nothing kept: "Quote updated"; an error: the error', () => {
    expect(linkedQuoteSaveToast({ eventError: null, lineupKept: false, heldBack: false }, t)).toEqual({ message: 'Quote updated', type: 'success' });
    expect(linkedQuoteSaveToast({ eventError: new Error('offline'), lineupKept: false, heldBack: true }, t)).toEqual({
      message: 'Quote updated, but the event was not: offline',
      type: 'error',
    });
  });
  it('translated in every language, French with tu, Italian says gig', () => {
    for (const key of [HELD, BOTH, LINEUP]) {
      for (const [lang, dict] of Object.entries({ it: it_, es, fr, de, pt })) expect((dict as Record<string, string>)[key], `${lang}: ${key}`).toBeTruthy();
      expect((fr as Record<string, string>)[key]).not.toMatch(/\bvous\b|\bvotre\b|\bvos\b/i);
      expect((it_ as Record<string, string>)[key]).toMatch(/\bgig\b/);
      expect((it_ as Record<string, string>)[key]).not.toMatch(/concert/i);
    }
  });
});

describe('the price of a gig that follows its quote', () => {
  it('on a hold too, it is told: a deposit can be over it', async () => {
    const told: string[] = [];
    const on = (e: Event) => void told.push((e as CustomEvent<{ eventId: string }>).detail.eventId);
    window.addEventListener('bw:gig-price-saved', on);
    db.events = [{ id: 'hold', status: 'tentative', fee: 800 }];
    const when = { event_date: '2027-01-16', start_time: '20:00', end_time: null };
    await updateLinkedQuoteEvent('hold', { fee: 500 }, when);
    await updateLinkedQuoteEvent('hold', { title: 'Winter party' }, when);
    window.removeEventListener('bw:gig-price-saved', on);
    expect(told).toEqual(['hold']);
  });
});
