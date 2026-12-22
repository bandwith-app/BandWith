// Review of #736, L2: a filter on an embedded table (`.eq('events.band_id', x)`
// with `events!inner(...)`) is read by PostgREST on the embedded rows. The
// demo read it as the row's own column and returned nothing, so the member's
// gigs to come (case 192) came back empty in the demo only.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';

describe('demo: filters on an embedded table', () => {
  it('an inner embed keeps the rows whose embedded row matches, and only those', async () => {
    const c = createDemoClient() as any;
    const { data: admins } = await c.from('band_members').select('*').eq('role', 'admin');
    const band = admins[0].band_id as string;
    const me = admins[0].user_id as string;
    const all = await c.from('event_members').select('event_id, events!inner(id, band_id)').eq('user_id', me);
    const ofBand = (all.data as any[]).filter((r) => r.events?.band_id === band);
    expect(ofBand.length).toBeGreaterThan(0);

    const { data, error } = await c
      .from('event_members')
      .select('event_id, events!inner(id, band_id)')
      .eq('user_id', me)
      .eq('events.band_id', band);
    expect(error).toBeNull();
    expect((data as any[]).length).toBe(ofBand.length);
    expect((data as any[]).every((r) => r.events.band_id === band)).toBe(true);

    const none = await c.from('event_members').select('event_id, events!inner(id, band_id)').eq('user_id', me).eq('events.band_id', 'no-such-band');
    expect(none.data).toEqual([]);
  });
});
