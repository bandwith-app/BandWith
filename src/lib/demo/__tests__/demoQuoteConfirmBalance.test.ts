/**
 * Codex r10 #10: the demo answers the three RPCs 264 added, as the app calls
 * them: "Confirm as Gig" and its Undo (bw_event_confirm_as_gig,
 * bw_event_unconfirm_gig) and Final balance's checked publish with the send
 * recorded (bw_quote_balance_publish_checked), its pending send confirmed or
 * put back (185's bw_quote_balance_mark_sent / bw_quote_balance_send_failed).
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';

describe('demo client: Confirm as Gig and Final balance (264)', () => {
  let c: any;
  let wedding: string;
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    wedding = (await c.from('quotes').select('id').eq('event_name', 'Hudson Valley Wedding').single()).data.id;
  });

  it('confirms a date on hold, and its Undo puts it back on hold', async () => {
    const ev = (await c.from('events').select('id, status').eq('title', 'Jazz Club Night').single()).data;
    expect(ev.status).toBe('tentative');
    const res = await c.rpc('bw_event_confirm_as_gig', { p_event_id: ev.id });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ event_id: ev.id, confirmed: true, changed: true });
    expect(res.data.undo).toBeTruthy();
    expect((await c.from('events').select('status').eq('id', ev.id).single()).data.status).toBe('confirmed');
    const undo = await c.rpc('bw_event_unconfirm_gig', { p_event_id: ev.id, p_undo: res.data.undo });
    expect(undo.error).toBeNull();
    expect(undo.data).toMatchObject({ event_id: ev.id, undone: true });
    expect((await c.from('events').select('status').eq('id', ev.id).single()).data.status).toBe('tentative');
  });

  it('an Undo after the date changed meanwhile does nothing', async () => {
    const ev = (await c.from('events').select('id').eq('title', 'Jazz Club Night').single()).data;
    const res = await c.rpc('bw_event_confirm_as_gig', { p_event_id: ev.id });
    await c.from('events').update({ fee: 1600, updated_at: new Date(Date.now() + 1000).toISOString() }).eq('id', ev.id);
    const undo = await c.rpc('bw_event_unconfirm_gig', { p_event_id: ev.id, p_undo: res.data.undo });
    expect(undo.data?.undone).toBe(false);
    expect((await c.from('events').select('status').eq('id', ev.id).single()).data.status).toBe('confirmed');
  });

  // As 264: confirming a date whose quote is not accepted accepts it with the date; Event Detail's
  // "Revert to quote" (no record) puts the date on hold and the quote back to sent.
  it('confirm accepts the date\'s quote; Revert to quote puts it back to sent', async () => {
    const ev = (await c.from('events').select('id, band_id').eq('title', 'Jazz Club Night').single()).data;
    await c.from('events').update({ status: 'tentative' }).eq('id', ev.id);
    const quoteId = '00000000-0000-4000-8000-00000000c0de';
    await c.from('quotes').insert({ id: quoteId, band_id: ev.band_id, status: 'sent', sent_at: new Date().toISOString(), client_name: 'Jordan Lee',
      event_name: 'Jazz Club Night', converted_to_event_id: ev.id });
    const res = await c.rpc('bw_event_confirm_as_gig', { p_event_id: ev.id });
    expect(res.data).toMatchObject({ confirmed: true, changed: true });
    expect((await c.from('quotes').select('status').eq('id', quoteId).single()).data.status).toBe('accepted');
    const back = await c.rpc('bw_event_unconfirm_gig', { p_event_id: ev.id });
    expect(back.data).toMatchObject({ undone: true });
    expect((await c.from('events').select('status').eq('id', ev.id).single()).data.status).toBe('tentative');
    expect((await c.from('quotes').select('status, response_type').eq('id', quoteId).single()).data).toEqual({ status: 'sent', response_type: null });
  });

  const balance = { v: 1, currency: 'USD', total: 3600, received: [], other: 0, amount: 3600, amountLabel: '$3,600.00', cash: 'Cash on the day' };
  const expectOf = async () => {
    const l = (await c.from('quote_links').select('version, accepted_version, status, token, balance_version, balance_paid_at').eq('quote_id', wedding).single()).data;
    return { version: l.version, accepted_version: l.accepted_version, status: l.status, token: l.token, balance_version: l.balance_version ?? 0, paid: !!l.balance_paid_at, basis: 'quote' };
  };

  it('publishes the balance and records the send as pending; confirmed, it stays sent', async () => {
    const res = await c.rpc('bw_quote_balance_publish_checked', {
      p_quote_id: wedding, p_balance: balance, p_expect: await expectOf(), p_send: { kind: 'sent', channel: 'copy', pending: true },
    });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ kind: 'balance_requested', pending: true });
    expect(res.data.token).toMatch(/^[0-9a-f]{64}$/);
    const ok = await c.rpc('bw_quote_balance_mark_sent', { p_quote_id: wedding, p_kind: 'sent', p_channel: 'copy', p_balance_version: res.data.balance_version, p_pending: false });
    expect(ok.error).toBeNull();
    const l = (await c.from('quote_links').select('balance_sent_at, balance_sent').eq('quote_id', wedding).single()).data;
    expect(l.balance_sent_at).toBeTruthy();
    expect(l.balance_sent?.amount).toBe(3600);
  });

  it('a pending send that failed is put back: nothing recorded as sent', async () => {
    await c.from('quote_links').update({ balance_sent_at: null, balance_sent: null }).eq('quote_id', wedding);
    const res = await c.rpc('bw_quote_balance_publish_checked', {
      p_quote_id: wedding, p_balance: balance, p_expect: await expectOf(), p_send: { kind: 'sent', channel: 'copy', pending: true },
    });
    const back = await c.rpc('bw_quote_balance_send_failed', { p_quote_id: wedding, p_balance_version: res.data.balance_version });
    expect(back.data).toBe(true);
    const l = (await c.from('quote_links').select('balance_sent_at, balance_sent').eq('quote_id', wedding).single()).data;
    expect(l.balance_sent_at).toBeNull();
    expect(l.balance_sent).toBeNull();
  });

  it('the link the sheet read moved on: BW_QUOTE_CHANGED, nothing published', async () => {
    const x = await expectOf();
    const res = await c.rpc('bw_quote_balance_publish_checked', {
      p_quote_id: wedding, p_balance: balance, p_expect: { ...x, balance_version: x.balance_version + 5 }, p_send: { kind: 'sent', channel: 'copy', pending: true },
    });
    expect(res.data).toBeNull();
    expect(res.error?.message).toMatch(/BW_QUOTE_CHANGED/);
  });
});
