import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Plan R6 (decision D2): the band rider is copied into each gig, never
 * linked. Run against the demo backend, which mirrors migration 208: its
 * trigger (a new gig copies the band rider) and the tables as the app
 * reads and writes them.
 */
vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  return { supabase: createDemoClient() };
});

import { supabase } from '@/lib/supabase';
import { IDS } from '@/lib/demo/seed';
import { getEventRider, getEventStage, saveEventStage } from '@/lib/services/eventStage';
import { applyBandRiderToGig, getBandStage, listGigsToUpdate, saveBandStage } from '@/lib/services/bandStage';
import { bandRiderFromGig, riderChanges } from '@/lib/bandRider';

const db = supabase as any;
const BAND = IDS.band;
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
let n = 0;
const newGig = async (title: string, extra: Record<string, unknown> = {}) => {
  const id = `r6-gig-${++n}`;
  await db.from('events').insert({ id, band_id: BAND, title, event_type: 'gig', status: 'confirmed', event_date: day(20 + n), ...extra });
  return id;
};

beforeEach(async () => {
  // Every test starts from the band rider made from the wedding's saved stage.
  const wedding = (await db.from('event_stage').select('*').eq('band_id', BAND)).data.find((r: any) => (r.plots ?? []).length > 1);
  const { asStageData } = await import('@/lib/stagePlot');
  await saveBandStage(BAND, bandRiderFromGig(asStageData(wedding), 'Hot meal for 6 after soundcheck.'));
});

describe('band rider: read and save', () => {
  it('saves the whole rider and reads it back', async () => {
    const { data } = await getBandStage(BAND);
    expect(data?.terms).toBe('Hot meal for 6 after soundcheck.');
    expect(data?.stage.plots.map((p) => p.name)).toEqual(['Full band', 'Trio']);
    expect(data?.stage.plots[0].items.some((i) => i.kind === 'riser')).toBe(true);
    expect(data?.stage.inputs).toHaveLength(13);
    expect(data?.stage.venueAgreed).toBe(false);
    expect(data?.stage.showInfo).toBeUndefined();
  });

  it('a band without one reads null, not an error', async () => {
    const out = await getBandStage('no-such-band');
    expect(out).toEqual({ data: null, error: null, available: true, mixes: true });
  });
});

describe('a new gig copies the band rider', () => {
  it('starts with the band rider as its own saved stage', async () => {
    const id = await newGig('Brooklyn Bowl');
    const { data: band } = await getBandStage(BAND);
    const { data: gig } = await getEventStage(id);
    expect(gig?.saved).toBe(true);
    expect(riderChanges(band!.stage, gig!.data)).toEqual([]);
    expect(gig!.data.venueAgreed).toBe(false);
    expect(gig!.data.showInfo ?? {}).toEqual({});
  });

  it('a rehearsal and a personal gig get none', async () => {
    const reh = await newGig('Rehearsal', { event_type: 'rehearsal' });
    const solo = await newGig('Solo gig', { band_id: null });
    expect((await getEventStage(reh)).data?.saved).toBe(false);
    expect((await getEventStage(solo)).data?.saved).toBe(false);
  });

  it('is a copy: changing the band rider later leaves the gig alone', async () => {
    const id = await newGig('Mercury Lounge');
    const { data: band } = await getBandStage(BAND);
    await saveBandStage(BAND, { ...band!, stage: { ...band!.stage, mixer: 'X32' } });
    expect((await getEventStage(id)).data?.data.mixer).toBe('XR18');
  });
});

describe('"Update gigs coming up"', () => {
  it('lists only the upcoming gigs whose rider differs, soonest first, with what differs', async () => {
    const same = await newGig('Same as the band');
    const changed = await newGig('Changed');
    const past = await newGig('Last month', { event_date: day(-30) });
    for (const id of [changed, past]) {
      const { data } = await getEventStage(id);
      await saveEventStage(id, BAND, { ...data!.data, mixer: 'House desk', venueProvides: ['PA'] });
    }
    const { data: band } = await getBandStage(BAND);
    const { data: gigs } = await listGigsToUpdate(BAND, band!);
    const ids = gigs.map((g) => g.eventId);
    expect(ids).toContain(changed);
    expect(ids).not.toContain(same);
    expect(ids).not.toContain(past);
    const row = gigs.find((g) => g.eventId === changed)!;
    expect(row.changes).toEqual(['mixer', 'provides']);
    expect(row.title).toBe('Changed');
    expect(gigs.map((g) => g.date)).toEqual([...gigs.map((g) => g.date)].sort());
  });

  it('updating a gig rewrites its copy and keeps its day of show', async () => {
    const id = await newGig('Rockwood');
    const { data: gig } = await getEventStage(id);
    await saveEventStage(id, BAND, { ...gig!.data, mixer: 'House desk', venueAgreed: true, showInfo: { contactName: 'Leo M.', doors: '19:30' } });
    const { data: band } = await getBandStage(BAND);
    const target = (await listGigsToUpdate(BAND, band!)).data.find((g) => g.eventId === id)!;
    const out = await applyBandRiderToGig(BAND, target, band!);
    expect(out).toEqual({ error: null, newVersion: null });
    const after = (await getEventStage(id)).data!.data;
    expect(riderChanges(band!.stage, after)).toEqual([]);
    expect(after.showInfo).toEqual({ contactName: 'Leo M.', doors: '19:30' });
    expect(after.venueAgreed).toBe(false);
    expect((await listGigsToUpdate(BAND, band!)).data.map((g) => g.eventId)).not.toContain(id);
  });

  it('a rider already sent gets a new version: never edited in place', async () => {
    const id = await newGig('Bowery Ballroom');
    await db.from('contracts').insert({ id: 'r6-rider-sent', band_id: BAND, event_id: id, type: 'rider', title: 'Technical rider · Bowery Ballroom', client_name: 'Bowery Ballroom', version: 2, status: 'viewed', sent_at: '2026-12-01T15:00:00Z', viewed_at: '2026-12-01T16:00:00Z' });
    const { data: gig } = await getEventStage(id);
    await saveEventStage(id, BAND, { ...gig!.data, bandBrings: ['Backline only'] });
    const { data: band } = await getBandStage(BAND);
    const target = (await listGigsToUpdate(BAND, band!)).data.find((g) => g.eventId === id)!;
    expect(target.rider).toMatchObject({ version: 2, sent: true });
    const out = await applyBandRiderToGig(BAND, target, band!);
    expect(out).toEqual({ error: null, newVersion: 3 });
    const rider = (await getEventRider(id)).data!;
    expect(rider).toMatchObject({ version: 3, status: 'draft', sentAt: null, viewedAt: null });
    expect(riderChanges(band!.stage, (await getEventStage(id)).data!.data)).toEqual([]);
  });

  it('a rider still in draft keeps its version', async () => {
    const id = await newGig('Elsewhere');
    await db.from('contracts').insert({ id: 'r6-rider-draft', band_id: BAND, event_id: id, type: 'rider', title: 'Technical rider · Elsewhere', client_name: 'Elsewhere', version: 1, status: 'draft', sent_at: null, viewed_at: null });
    const { data: gig } = await getEventStage(id);
    await saveEventStage(id, BAND, { ...gig!.data, mixer: 'House desk' });
    const { data: band } = await getBandStage(BAND);
    const target = (await listGigsToUpdate(BAND, band!)).data.find((g) => g.eventId === id)!;
    expect((await applyBandRiderToGig(BAND, target, band!)).newVersion).toBeNull();
    expect((await getEventRider(id)).data).toMatchObject({ version: 1, status: 'draft' });
  });
});
