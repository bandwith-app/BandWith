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
    expect(r.gig).toEqual({ event_id: 'e1', confirmed: true, failed: null, reason: null });
    expect(ok.db.events[0]).toMatchObject({ status: 'confirmed', fee: 4700 });
    // Undo puts the date back on hold, at its old fee.
    expect((ok.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row).undone).toBe(true);
    expect(ok.db.events[0]).toMatchObject({ status: 'tentative', fee: 4000 });

    const off = setup({ id: 'e1', band_id: 'b1', status: 'cancelled' });
    const r2 = off.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    expect((r2.gig as Row).confirmed).toBe(false);
    // M3: a gig that can never be confirmed says why.
    expect((r2.gig as Row).reason).toBe('cancelled');
    expect(off.db.events[0].status).toBe('cancelled');
    const draft = setup({ id: 'e1', band_id: 'b1', status: 'draft' });
    expect(((draft.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row).gig as Row).reason).toBe('not_on_hold');
  });

  it('review L5: a decline reports the gig as not confirmed, as the server does', () => {
    const { call } = setup({ id: 'e1', band_id: 'b1', status: 'confirmed' });
    const r = call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'declined' }).data as Row;
    expect((r.gig as Row).confirmed).toBe(false);
  });

  it('review L2: Undo restores a missing fee and currency, and the page\'s accepted name', () => {
    const { db, call } = setup({ id: 'e1', band_id: 'b1', status: 'tentative', fee: null, currency: null });
    const r = call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    expect(db.quote_links[0].accepted_client_name).toBe('Northwind Conferences');
    expect((call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row).undone).toBe(true);
    expect(db.events[0]).toMatchObject({ status: 'tentative', fee: null, currency: null });
    expect(db.quote_links[0].accepted_client_name).toBeNull();
  });

  it('review H2: no Undo once the gig moved on (Try again confirmed it) or the quote was written again', () => {
    const { db, call } = setup({ id: 'e1', band_id: 'b1', status: 'cancelled' });
    const r = call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    db.events[0].status = 'confirmed';
    db.events[0].updated_at = 'later';
    expect(call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data).toEqual({ undone: false, reason: 'changed' });
    expect(db.quotes[0].status).toBe('accepted');

    const edited = setup();
    const r2 = edited.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'declined' }).data as Row;
    edited.db.quotes[0].updated_at = 'edited later';
    expect((edited.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r2.undo }).data as Row).undone).toBe(false);

    const made = setup();
    const r3 = made.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    made.db.events.push({ id: 'e9', band_id: 'b1', status: 'confirmed', quote_id: 'q1' });
    expect((made.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r3.undo }).data as Row).undone).toBe(false);
  });

  it('review H1: a forged record cannot take back the client\'s own yes, nor another admin\'s answer', () => {
    const { db, call } = setup();
    Object.assign(db.quotes[0], { status: 'accepted', responded_at: 't1', updated_at: 't1' });
    Object.assign(db.quote_links[0], { status: 'accepted', responded_at: 't1' });
    db.quote_activity.push({ id: 'a1', quote_id: 'q1', kind: 'accepted', actor_id: null, created_at: 't1' });
    const forged = { outcome: 'accepted', at: 't1', activity_id: 'a1', quote: { status: 'viewed' }, link: { status: 'viewed' } };
    expect(call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: forged }).data).toEqual({ undone: false, reason: 'changed' });
    expect(db.quote_links[0].status).toBe('accepted');
    expect(db.quote_activity).toHaveLength(1);

    const mine = setup();
    const r = mine.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'declined' }).data as Row;
    mine.db.quote_activity[0].actor_id = 'someone-else';
    expect((mine.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row).undone).toBe(false);
  });

  it('review L4: an Undo 11 minutes after the tap is refused as too late, 9 minutes after it works', () => {
    const run = (mins: number) => {
      const { db, call } = setup({ id: 'e1', band_id: 'b1', status: 'tentative', fee: 4000 });
      const r = call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
      const then = new Date(Date.now() - mins * 60_000).toISOString();
      for (const row of [db.quotes[0], db.quote_links[0]]) row.responded_at = then;
      db.quotes[0].updated_at = then;
      db.quote_activity[0].created_at = then;
      db.events[0].updated_at = then;
      // The step's own row ages with it (the app's record is not read).
      const kept = db.quote_outcome_undo[0];
      kept.created_at = then;
      Object.assign(kept.record, { at: then, event: { ...(kept.record.event as Row), at: then } });
      return { db, out: call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row };
    };
    expect(run(9).out.undone).toBe(true);
    const late = run(11);
    expect(late.out).toEqual({ undone: false, reason: 'too_late' });
    expect(late.db.quotes[0].status).toBe('accepted');
    expect(late.db.events[0].status).toBe('confirmed');
  });

  it('review L4: with no client page the history row still says who wrote the answer', () => {
    const { db, call } = setup();
    db.quote_links.length = 0;
    const r = call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    expect(db.quote_activity).toHaveLength(1);
    expect(db.quote_activity[0].actor_id).toBe('me');
    db.quote_activity[0].actor_id = 'another-admin';
    expect((call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row).undone).toBe(false);
    expect(db.quotes[0].status).toBe('accepted');
    db.quote_activity[0].actor_id = 'me';
    expect((call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: r.undo }).data as Row).undone).toBe(true);
    expect(db.quote_activity).toHaveLength(0);
  });

  it('review 4 L2 L3: nothing about the gig is read from the app\'s record: a forged "confirmed here" or fee has no effect', () => {
    // The step did not confirm this gig: a record that says it did cannot make the Undo touch it.
    const done = setup({ id: 'e1', band_id: 'b1', status: 'confirmed', fee: 1800 });
    const r = done.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    const forged = { ...(r.undo as Row), event: { ...((r.undo as Row).event as Row), confirmed_here: true, fee: 1 } };
    expect((done.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: forged }).data as Row).undone).toBe(true);
    expect(done.db.events[0]).toMatchObject({ status: 'confirmed', fee: 1800 });
    // The step did confirm it: a record that says it did not, with a nonsense fee, still undoes it at its real old fee.
    const real = setup({ id: 'e1', band_id: 'b1', status: 'tentative', fee: 4000 });
    const r2 = real.call('bw_quote_mark_outcome', { p_quote_id: 'q1', p_outcome: 'accepted' }).data as Row;
    expect((r2.undo as Row).hold).toBeUndefined();
    expect(((r2.undo as Row).event as Row).confirmed_here).toBeUndefined();
    const neg = { ...(r2.undo as Row), event: { ...((r2.undo as Row).event as Row), confirmed_here: false, fee: -5 } };
    expect((real.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: neg }).data as Row).undone).toBe(true);
    expect(real.db.events[0]).toMatchObject({ status: 'tentative', fee: 4000 });
    // Its row is gone with the Undo: a replay finds nothing.
    expect(real.call('bw_quote_outcome_undo', { p_quote_id: 'q1', p_undo: neg }).data).toEqual({ undone: false, reason: 'changed' });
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
