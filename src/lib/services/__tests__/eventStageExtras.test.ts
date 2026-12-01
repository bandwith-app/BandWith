import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Plan R3/R4: risers, power drops, stands, IEM packs (plot_extras) and the
 * day-of-show details (show_info) live in their own columns (206). Until 206
 * is applied the app reads and saves everything else as before, input
 * details (205) included.
 */
const NEW = ['plot_extras', 'show_info'];
const db = vi.hoisted(() => ({
  has206: true,
  selects: [] as string[],
  upserts: [] as Record<string, unknown>[],
  row: {
    plots: [{ id: 'p1', name: 'Full band', items: [{ id: 'dr', kind: 'player', code: 'DR', x: 0.5, y: 0.3 }] }],
    inputs: [{ id: 'ch-0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' }],
    band_brings: [],
    venue_provides: [],
    venue_agreed: false,
    updated_at: '2026-12-01T15:00:00Z',
    input_details: { 'ch-0': { notes: 'Port side' } },
    plot_extras: { p1: [{ id: 'r1', kind: 'riser', x: 0.5, y: 0.3, width_m: 2.4, depth_m: 2.4, height_m: 0.4 }] },
    show_info: { contact_name: 'Leo Marino', contact_phone: '+1 914 555 0142' },
  } as Record<string, unknown>,
}));

vi.mock('@/lib/supabase', () => {
  const from = () => {
    let cols = '';
    let upsert: Record<string, unknown> | null = null;
    const missing = (msg: string, code: string) => ({ data: null, error: { code, message: msg } });
    const q: any = {
      select(c: string) {
        cols = c;
        if (!upsert) db.selects.push(c);
        return q;
      },
      eq: () => q,
      upsert(r: Record<string, unknown>) {
        upsert = r;
        db.upserts.push(r);
        return q;
      },
      async maybeSingle() {
        if (!db.has206 && cols.includes('plot_extras')) return missing('column event_stage.plot_extras does not exist', '42703');
        const { plot_extras, show_info, ...rest } = db.row;
        return { data: db.has206 && cols.includes('plot_extras') ? db.row : rest, error: null };
      },
      then(res: (v: unknown) => void) {
        if (upsert && !db.has206 && ('plot_extras' in upsert || 'show_info' in upsert)) {
          return res(missing("Could not find the 'plot_extras' column of 'event_stage' in the schema cache", 'PGRST204'));
        }
        return res({ data: [{ event_id: 'e1' }], error: null });
      },
    };
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: null, error: null }) } };
});

import { getEventStage, saveEventStage } from '../eventStage';
import { asStageData } from '@/lib/stagePlot';

beforeEach(() => {
  db.has206 = true;
  db.selects.length = 0;
  db.upserts.length = 0;
});

describe('event stage with plot extras and day-of-show details', () => {
  it('reads them', async () => {
    const { data } = await getEventStage('e1');
    expect(data?.data.plots[0].items.map((i) => i.kind)).toEqual(['player', 'riser']);
    expect(data?.data.showInfo).toEqual({ contactName: 'Leo Marino', contactPhone: '+1 914 555 0142' });
    expect(data?.data.inputDetails).toEqual({ 'ch-0': { notes: 'Port side' } });
  });

  it('before 206: reads the stage and its input details without them', async () => {
    db.has206 = false;
    const { data, error } = await getEventStage('e1');
    expect(error).toBeNull();
    expect(data?.data.inputDetails).toEqual({ 'ch-0': { notes: 'Port side' } });
    expect(data?.data.extrasLoaded).toBeUndefined();
    expect(db.selects[db.selects.length - 1]).toContain('input_details');
    expect(NEW.some((c) => db.selects[db.selects.length - 1].includes(c))).toBe(false);
  });

  it('saves them in their own columns', async () => {
    const { data } = await getEventStage('e1');
    await saveEventStage('e1', 'b1', data!.data);
    expect(db.upserts[0].plot_extras).toEqual({ p1: [{ id: 'r1', kind: 'riser', x: 0.5, y: 0.3, width_m: 2.4, depth_m: 2.4, height_m: 0.4 }] });
    expect(db.upserts[0].show_info).toEqual({ contact_name: 'Leo Marino', contact_phone: '+1 914 555 0142' });
    expect((db.upserts[0].plots as any[])[0].items).toHaveLength(1);
  });

  it('before 206: the save goes through without them, input details kept', async () => {
    db.has206 = false;
    const stage = asStageData(db.row as any);
    const { error } = await saveEventStage('e1', 'b1', stage);
    expect(error).toBeNull();
    const last = db.upserts[db.upserts.length - 1];
    expect(NEW.some((c) => c in last)).toBe(false);
    expect(last.input_details).toEqual({ 'ch-0': { notes: 'Port side' } });
  });
});
