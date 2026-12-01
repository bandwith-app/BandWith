import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Plan R2: stand / 48 V / notes live in event_stage.input_details (205).
 * Until 205 is applied the app reads and saves the stage as before, and a
 * save that does not touch the details never wipes them.
 */
const db = vi.hoisted(() => ({
  has205: true,
  selects: [] as string[],
  upserts: [] as Record<string, unknown>[],
  row: {
    plots: [],
    inputs: [{ id: 'ch-0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta' }],
    band_brings: [],
    venue_provides: [],
    venue_agreed: false,
    updated_at: '2026-12-01T15:00:00Z',
    input_details: { 'ch-0': { notes: 'Port side' } },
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
        if (!db.has205 && cols.includes('input_details')) return missing('column event_stage.input_details does not exist', '42703');
        const { input_details, ...rest } = db.row;
        return { data: db.has205 ? db.row : rest, error: null };
      },
      then(res: (v: unknown) => void) {
        if (upsert && !db.has205 && 'input_details' in upsert) {
          return res(missing("Could not find the 'input_details' column of 'event_stage' in the schema cache", 'PGRST204'));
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
  db.has205 = true;
  db.selects.length = 0;
  db.upserts.length = 0;
});

describe('event stage with input details', () => {
  it('reads the details', async () => {
    const { data, error } = await getEventStage('e1');
    expect(error).toBeNull();
    expect(data?.data.inputDetails).toEqual({ 'ch-0': { notes: 'Port side' } });
  });

  it('before 205: reads the stage without them instead of hiding it', async () => {
    db.has205 = false;
    const { data, error } = await getEventStage('e1');
    expect(error).toBeNull();
    expect(data?.saved).toBe(true);
    expect(data?.data.inputs).toHaveLength(1);
    expect(db.selects).toHaveLength(2);
  });

  it('a save with details clears them when emptied, and leaves them alone when not loaded', async () => {
    const stage = asStageData(db.row as any);
    await saveEventStage('e1', 'b1', { ...stage, inputDetails: {} });
    expect(db.upserts[0].input_details).toEqual({});
    const { inputDetails: _drop, ...without } = stage;
    await saveEventStage('e1', 'b1', without);
    expect(db.upserts[1]).not.toHaveProperty('input_details');
  });

  it('before 205: the save goes through without the details', async () => {
    db.has205 = false;
    const stage = asStageData(db.row as any);
    const { error } = await saveEventStage('e1', 'b1', stage);
    expect(error).toBeNull();
    expect(db.upserts).toHaveLength(2);
    expect(db.upserts[1]).not.toHaveProperty('input_details');
  });
});
