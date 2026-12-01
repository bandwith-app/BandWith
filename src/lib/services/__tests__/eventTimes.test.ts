import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Plan R3: the tech pack prints the gig's load-in, soundcheck and show times. */
const db = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, error: null as unknown, table: '' }));

vi.mock('@/lib/supabase', () => {
  const q: any = {
    select: () => q,
    eq: () => q,
    maybeSingle: async () => ({ data: db.row, error: db.error }),
  };
  return { supabase: { from: (t: string) => ((db.table = t), q) } };
});

import { getEventTimes } from '../eventStage';

beforeEach(() => {
  db.row = null;
  db.error = null;
});

describe('getEventTimes', () => {
  it('reads the gig’s times, the start time before the older time column', async () => {
    db.row = { time: '20:00:00', start_time: '19:00:00', end_time: '23:00:00', load_in_time: '15:00:00', soundcheck_time: '16:30:00' };
    expect(await getEventTimes('e1')).toEqual({ loadIn: '15:00:00', soundcheck: '16:30:00', show: '19:00:00', end: '23:00:00' });
    expect(db.table).toBe('events');
    db.row = { time: '20:00:00', start_time: null, end_time: null, load_in_time: null, soundcheck_time: null };
    expect((await getEventTimes('e1')).show).toBe('20:00:00');
  });

  it('gives nothing when the row cannot be read (the PDF just leaves the times out)', async () => {
    db.error = { message: 'permission denied' };
    expect(await getEventTimes('e1')).toEqual({});
  });
});
