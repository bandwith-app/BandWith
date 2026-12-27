/**
 * "Mark as sent" from a copy that is behind (two devices, a sheet never told, a request that arrives late) never
 * writes over what the client or the venue has answered since. Run on the demo backend, which filters as the
 * database does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  return { supabase: createDemoClient(), getSafeUser: vi.fn() };
});

import { supabase } from '@/lib/supabase';
import { IDS } from '@/lib/demo/seed';
import { acceptQuote, dbQuoteToAppQuote, declineQuote, isAnsweredMeanwhileError, isQuoteMovedError, sendQuote } from '../quotes';
import { acceptedDifferences, keepAccepted } from '../acceptedVersion';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { markRiderSent } from '../contracts';
import { applyBandRiderToGig, getBandStage, listGigsToUpdate, saveBandStage } from '../bandStage';
import { getEventStage, saveEventStage } from '../eventStage';

const db = supabase as any;
let n = 0;
const T = '2026-12-01T15:00:00.000Z';
const newQuote = async (over: Record<string, unknown> = {}) => {
  const id = `00000000-0000-4000-8000-0000000009${String(++n).padStart(2, '0')}`;
  await db.from('quotes').insert({ id, band_id: IDS.band, quote_number: `Q-9${n}`, client_name: 'Jordan Lee', status: 'draft', currency: 'USD', total: 4200, sent_at: null, ...over });
  return id;
};
const quoteRow = async (id: string) => (await db.from('quotes').select('*').eq('id', id).maybeSingle()).data;
const newRider = async (over: Record<string, unknown> = {}) => {
  const id = `rider-sent-${++n}`;
  await db.from('contracts').insert({ id, band_id: IDS.band, type: 'rider', title: 'Technical rider', client_name: 'Rockwood', version: 1, status: 'draft', sent_at: null, viewed_at: null, ...over });
  return id;
};
const doc = async (id: string) => (await db.from('contracts').select('*').eq('id', id).maybeSingle()).data;

afterEach(() => vi.restoreAllMocks());

describe('a quote marked as sent', () => {
  it('a draft is sent', async () => {
    const id = await newQuote();
    const r = await sendQuote(id);
    expect(r).toMatchObject({ error: null, sent: true, data: { status: 'sent' } });
    expect((await quoteRow(id)).sent_at).toBeTruthy();
  });

  it('one with no status yet is a draft too', async () => {
    const id = await newQuote({ status: null });
    expect(await sendQuote(id)).toMatchObject({ sent: true, data: { status: 'sent' } });
  });

  it.each(['accepted', 'declined', 'viewed', 'negotiating', 'expired', 'archived', 'sent'])('%s since: nothing is written, and it comes back as it is', async (status) => {
    const id = await newQuote({ status, sent_at: T, accepted_at: status === 'accepted' ? T : null });
    const before = await quoteRow(id);
    const r = await sendQuote(id);
    expect(r).toMatchObject({ error: null, sent: false, data: { id, status, sent_at: T } });
    expect(await quoteRow(id)).toEqual(before);
  });

  it('a request that arrives after the client’s yes writes nothing', async () => {
    const id = await newQuote({ status: 'sent', sent_at: T });
    await db.from('quotes').update({ status: 'accepted', accepted_at: T }).eq('id', id);
    // Two of them, as a phone that tries again does.
    await Promise.all([sendQuote(id), sendQuote(id)]);
    expect(await quoteRow(id)).toMatchObject({ status: 'accepted', sent_at: T });
  });

  it('gone, or not theirs to change: an error, never "sent"', async () => {
    const r = await sendQuote('00000000-0000-4000-8000-000000000999');
    expect(r.data).toBeNull();
    expect(r.error).toBeTruthy();
  });
});

describe('the answer the band records, on a database before 294', () => {
  it.each([
    ['accepted', 'declined', (id: string) => acceptQuote(id)],
    ['declined', 'accepted', (id: string) => declineQuote(id, 'Too late')],
  ])('%s never over %s', async (_mine, theirs, act) => {
    const id = await newQuote({ status: theirs, sent_at: T });
    const before = await quoteRow(id);
    const r = await act(id);
    expect(isAnsweredMeanwhileError(r.error)).toBe(true);
    expect(await quoteRow(id)).toEqual(before);
  });

  it('an open quote takes it', async () => {
    const id = await newQuote({ status: 'viewed', sent_at: T });
    expect((await declineQuote(id, 'Another band')).data).toMatchObject({ status: 'declined' });
  });
});

describe('a rider marked as sent', () => {
  it('a draft is sent', async () => {
    const id = await newRider();
    expect((await markRiderSent(id)).data).toMatchObject({ status: 'sent' });
    expect((await doc(id)).sent_at).toBeTruthy();
  });

  it('the venue answered from the link meanwhile: it stays as their answer left it', async () => {
    const id = await newRider({ status: 'viewed', sent_at: T, viewed_at: T });
    const before = await doc(id);
    expect((await markRiderSent(id)).data).toMatchObject({ status: 'viewed', sent_at: T });
    expect(await doc(id)).toEqual(before);
  });

  it('opened, but with no send recorded: only the send is added', async () => {
    const id = await newRider({ status: 'viewed', viewed_at: T });
    const { data } = await markRiderSent(id);
    expect(data?.status).toBe('viewed');
    expect(data?.sent_at).toBeTruthy();
  });

  it('gone: an error', async () => {
    expect((await markRiderSent('no-such-rider')).error).toBeTruthy();
  });
});

describe('the band rider on a gig', () => {
  beforeEach(async () => {
    const wedding = (await db.from('event_stage').select('*').eq('band_id', IDS.band)).data.find((r: any) => (r.plots ?? []).length > 1);
    const { asStageData } = await import('@/lib/stagePlot');
    const { bandRiderFromGig } = await import('@/lib/bandRider');
    await saveBandStage(IDS.band, bandRiderFromGig(asStageData(wedding), ''));
  });

  it('the next version counts from the rider as it is now: never the number the venue already answered', async () => {
    const event = 'sent-over-gig';
    const day = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    await db.from('events').insert({ id: event, band_id: IDS.band, title: 'Rockwood', event_type: 'gig', status: 'confirmed', event_date: day });
    const id = await newRider({ event_id: event, version: 2, status: 'sent', sent_at: T });
    const { data: gig } = await getEventStage(event);
    await saveEventStage(event, IDS.band, { ...gig!.data, mixer: 'House desk' });
    const { data: band } = await getBandStage(IDS.band);
    const target = (await listGigsToUpdate(IDS.band, band!)).data.find((g) => g.eventId === event)!;
    // Another admin sent version 3 and the venue answered it, while this list was open.
    await db.from('contracts').update({ version: 3, status: 'viewed', viewed_at: T }).eq('id', id);
    expect(await applyBandRiderToGig(IDS.band, target, band!)).toEqual({ error: null, newVersion: 4 });
    expect(await doc(id)).toMatchObject({ version: 4, status: 'draft' });
  });
});

describe('"Keep what the client accepted" on a quote another admin has saved since it was read', () => {
  const T2 = '2026-12-01T16:00:00.000Z';
  const read = async () => {
    const id = await newQuote({ status: 'accepted', sent_at: T, updated_at: T, venue_name: 'Old Mill', client_notes: 'Load in from the back.' });
    const version = { snapshot: buildClientQuoteSnapshot(dbQuoteToAppQuote(await quoteRow(id)), 'en'), lang: 'en' };
    await db.from('quotes').update({ venue_name: 'Harbor Hall', client_notes: 'Load in from the front.', updated_at: T }).eq('id', id);
    const quote = dbQuoteToAppQuote(await quoteRow(id));
    return { id, version, quote, differences: await acceptedDifferences(quote, version) };
  };

  it('their notes stay, nothing is written, and it says why', async () => {
    const { id, version, quote, differences } = await read();
    await db.from('quotes').update({ client_notes: 'Ring the bell twice.', updated_at: T2 }).eq('id', id);
    const { error } = await keepAccepted(quote, version, differences);
    expect(isQuoteMovedError(error)).toBe(true);
    expect(await quoteRow(id)).toMatchObject({ venue_name: 'Harbor Hall', client_notes: 'Ring the bell twice.' });
  });

  it('nobody touched it: it goes back to what they accepted', async () => {
    const { id, version, quote, differences } = await read();
    expect((await keepAccepted(quote, version, differences)).error).toBeNull();
    expect(await quoteRow(id)).toMatchObject({ venue_name: 'Old Mill', client_notes: 'Load in from the back.' });
  });
});
