/**
 * 294 in the demo (12-20 #142 #144 #161), the rules the e2e suite runs on:
 * the band's answer with its Undo, a gig that could not be confirmed, and a
 * "Revert to quote" refused with its reason.
 */
import { describe, it, expect } from 'vitest';
import { demoQuoteAnswersRpc } from '../demoQuoteAnswers';
import type { Row } from '../seed';

const setup = (event?: Row) => {
  const db: Record<string, Row[]> = {
    quotes: [{ id: 'q1', band_id: 'b1', status: 'negotiating', total: 4700, currency: 'USD', converted_to_event_id: event?.id ?? null, client_name: 'Northwind Conferences' }],
    quote_links: [{ id: 'l1', quote_id: 'q1', status: 'discussing', version: 1 }],
    quote_activity: [],
    events: event ? [event] : [],
  };
  let n = 0;
  const ctx = { table: (t: string) => (db[t] ??= []), persist: () => {}, uuid: () => `id${++n}`, uid: 'me', isAdmin: (b: string) => b === 'b1' };
  return { db, call: (fn: string, args: Row) => demoQuoteAnswersRpc(fn, args, ctx) };
};

describe('demo 294', () => {
  it('#144: Declined, then Undo: the quote, its page and the activity are back as they were', () => {
    const { db, call } = setup();
    const r = call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'declined' }).data as Row;
    expect(db.quotes[0].status).toBe('declined');
    expect(db.quote_links[0].status).toBe('declined');
    expect(db.quote_activity).toHaveLength(1);
    const u = call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row;
    expect(u.undone).toBe(true);
    expect(db.quotes[0].status).toBe('negotiating');
    expect(db.quote_links[0].status).toBe('discussing');
    expect(db.quote_activity).toHaveLength(0);
  });

  it('#144: an answer that came first: BWQ21, nothing written', () => {
    const { db, call } = setup();
    db.quotes[0].status = 'accepted';
    expect(call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'declined' }).error?.code).toBe('BWQ21');
    expect(db.quotes[0].status).toBe('accepted');
  });

  it('#142: the gig on hold is confirmed at the accepted total; a cancelled one is reported not confirmed', () => {
    const ok = setup({ id: 'e1', band_id: 'b1', status: 'tentative', fee: 4000 });
    const r = ok.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    expect(r.gig).toEqual({ event_id: 'e1', confirmed: true, failed: null });
    expect(ok.db.events[0]).toMatchObject({ status: 'confirmed', fee: 4700 });
    // Undo puts the date back on hold, at its old fee.
    expect((ok.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row).undone).toBe(true);
    expect(ok.db.events[0]).toMatchObject({ status: 'tentative', fee: 4000 });

    const off = setup({ id: 'e1', band_id: 'b1', status: 'cancelled' });
    const r2 = off.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    expect((r2.gig as Row).confirmed).toBe(false);
    expect(off.db.events[0].status).toBe('cancelled');
  });

  it('#161: Revert to quote with the deposit paid is refused, with its reason', () => {
    const { db, call } = setup({ id: 'e1', band_id: 'b1', status: 'confirmed', deposit_paid: true, payment_status: 'partial' });
    expect(call('bw_event_revert_to_quote', { p_event_id: 'e1' }).data).toEqual({ event_id: 'e1', undone: false, reason: 'deposit_paid' });
    expect(db.events[0].status).toBe('confirmed');
  });

  it('#144: Revert to quote brings back a yes the band recorded; the client\'s own yes stays', () => {
    const band = setup({ id: 'e1', band_id: 'b1', status: 'tentative' });
    band.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' });
    expect(band.call('bw_event_revert_to_quote', { p_event_id: 'e1' }).data).toEqual({ event_id: 'e1', undone: true, quote_kept: false });
    expect(band.db.quotes[0].status).not.toBe('accepted');
    expect(band.db.events[0].status).toBe('tentative');

    const client = setup({ id: 'e1', band_id: 'b1', status: 'confirmed' });
    client.db.quotes[0].status = 'accepted';
    client.db.quote_links[0].status = 'accepted';
    client.db.quote_activity.push({ id: 'a1', quote_id: 'q1', kind: 'accepted', actor_id: null, created_at: 'x' });
    expect((client.call('bw_event_revert_to_quote', { p_event_id: 'e1' }).data as Row).quote_kept).toBe(true);
    expect(client.db.quotes[0].status).toBe('accepted');
  });
});
