// The demo answers bw_set_plug_in as migration 361 does.
import { describe, expect, it } from 'vitest';
import { demoPlugInsRpc, type DemoPlugCtx } from '@/lib/demo/demoPlugIns';
import type { Row } from '@/lib/demo/seed';

const db = () => {
  const tables: Record<string, Row[]> = {
    band_members: [{ band_id: 'b', user_id: 'admin' }, { band_id: 'b', user_id: 'sam' }],
    band_plug_ins: [{ band_id: 'b', user_id: 'sam', instrument: 'guitar', picks: ['amp', 'stereo'], set_by: 'self' }],
    band_stage: [{ band_id: 'b', updated_at: '2026-11-01T10:00:00Z', inputs: [], input_details: {} }],
    notifications: [], bands: [], profiles: [],
  };
  const ctx: DemoPlugCtx = { table: (n) => (tables[n] ??= []), persist: () => {}, uuid: () => 'x', uid: 'admin', isAdmin: () => true };
  const set = (more: Record<string, unknown>) => demoPlugInsRpc('bw_set_plug_in', { p_band_id: 'b', p_user_id: 'sam', p_instrument: 'guitar', ...more }, ctx)!;
  return { tables, set };
};

describe('demo bw_set_plug_in', () => {
  it('an admin with the member’s own choice (any order): the list goes in, the answer stays theirs', () => {
    const { tables, set } = db();
    expect(set({ p_picks: ['stereo', 'amp'], p_seen: '2026-11-01T10:00:00Z', p_inputs: [{ id: 'c1' }] })).toEqual({ data: 'ok' });
    expect(tables.band_stage[0].inputs).toEqual([{ id: 'c1' }]);
    expect(tables.band_plug_ins[0]).toMatchObject({ set_by: 'self', picks: ['amp', 'stereo'] });
  });
  it('another choice stays theirs', () => expect(db().set({ p_picks: ['di'] })).toEqual({ data: 'theirs' }));
  it('a thirteenth instrument is refused', () => {
    const { tables, set } = db();
    for (let i = 0; i < 11; i++) tables.band_plug_ins.push({ band_id: 'b', user_id: 'sam', instrument: `i${i}`, picks: ['di'], set_by: 'admin' });
    expect(set({ p_instrument: 'bass', p_picks: ['di'] }).error?.code).toBe('22023');
    expect(set({ p_instrument: 'i3', p_picks: ['amp'] })).toEqual({ data: 'ok' });
  });
});
