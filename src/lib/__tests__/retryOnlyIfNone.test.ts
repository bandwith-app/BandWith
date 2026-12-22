// @vitest-environment jsdom
/**
 * Re-check of #742 (R3): Try again writes a gig's setlist or stage only while it has none, checked
 * by the write itself.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, type FakeDb } from './fakeDb';

const server = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: { from: (t: string) => server.db.from(t) } }));

import { linkSetlistIfNone } from '@/lib/services/linkSetlist';
import { saveEventStage } from '@/lib/services/eventStage';
import { asStageData } from '@/lib/stagePlot';
import { clearUnsavedPartsForTests, keepUnsavedParts, stageSavedByHand, unsavedParts } from '@/lib/unsavedEventParts';

beforeEach(() => {
  clearUnsavedPartsForTests();
  server.db = fakeDb({ events: [{ id: 'e1', setlist_id: null }] });
});

describe('linkSetlistIfNone', () => {
  it('links a gig with no setlist', async () => {
    expect(await linkSetlistIfNone('e1', 'mine')).toBe('linked');
    expect(server.db.tables.events[0].setlist_id).toBe('mine');
  });

  it('leaves the one saved since', async () => {
    server.db.tables.events[0].setlist_id = 'hand';
    expect(await linkSetlistIfNone('e1', 'mine')).toBe('taken');
    expect(server.db.tables.events[0].setlist_id).toBe('hand');
  });

  it('its own link whose answer was lost counts as linked', async () => {
    server.db.tables.events[0].setlist_id = 'mine';
    expect(await linkSetlistIfNone('e1', 'mine')).toBe('linked');
  });

  it('a refused write is not a saved one', async () => {
    server.db.fail.events = [{ error: { message: 'no' } }];
    expect(await linkSetlistIfNone('e1', 'mine')).toBe('failed');
  });
});

describe('saveEventStage, only if none', () => {
  it('keeps the stage saved since, and says nothing is wrong', async () => {
    server.db.tables.event_stage = [{ event_id: 'e1', band_id: 'b1', mixer: 'hand' }];
    expect(await saveEventStage('e1', 'b1', { ...asStageData(null), mixer: 'wizard' }, { onlyIfNone: true })).toEqual({ error: null });
    expect(server.db.tables.event_stage[0].mixer).toBe('hand');
  });

  // 208: a new gig of a band with a rider starts with a copy of it, made with the gig.
  const MADE = '2026-12-21T15:00:00.123456+00:00';
  const wizard = { ...asStageData(null), mixer: 'wizard' };
  const gigWith = (updated_at: string) => {
    server.db.tables.events[0].created_at = MADE;
    server.db.tables.event_stage = [{ event_id: 'e1', band_id: 'b1', mixer: 'band rider', updated_at }];
  };

  it("replaces the band rider's copy nobody has touched (#742 T1)", async () => {
    gigWith(MADE);
    expect(await saveEventStage('e1', 'b1', wizard, { onlyIfNone: true })).toEqual({ error: null });
    expect(server.db.tables.event_stage).toHaveLength(1);
    expect(server.db.tables.event_stage[0].mixer).toBe('wizard');
  });

  it('keeps a copy saved by hand since', async () => {
    gigWith('2026-12-21T15:04:00+00:00');
    expect(await saveEventStage('e1', 'b1', wizard, { onlyIfNone: true })).toEqual({ error: null });
    expect(server.db.tables.event_stage[0].mixer).toBe('band rider');
  });

  it('refused over the copy: not saved, never "saved"', async () => {
    gigWith(MADE);
    // The insert finds the copy and writes nothing; the write over it is refused.
    server.db.fail.event_stage = [undefined as never, { error: { message: 'no' } }];
    expect((await saveEventStage('e1', 'b1', wizard, { onlyIfNone: true })).error).toBeTruthy();
    expect(server.db.tables.event_stage[0].mixer).toBe('band rider');
  });
});

describe('the stage saved by hand', () => {
  it('leaves Try again, unless a rider is still to be made', () => {
    keepUnsavedParts('e1', [{ key: 'stage', retry: async () => true }]);
    stageSavedByHand('e1');
    expect(unsavedParts('e1')).toEqual([]);
    keepUnsavedParts('e1', [{ key: 'stage', riderToo: true, retry: async () => true }]);
    stageSavedByHand('e1');
    expect(unsavedParts('e1')).toHaveLength(1);
  });
});
