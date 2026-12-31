/** The offline setlist's push (170) says no date: its consent sheet is for the night the gig opens on. */
import { describe, expect, it } from 'vitest';
import { pushTarget } from '@/lib/notificationRouting';
import { isNightAsked } from '@/lib/recurrenceSkips';

// As 170 writes it (made up).
const data = { kind: 'ready', event_id: 'e1', band_id: 'b1' };
const series = { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 }, date: '2026-11-02' };

describe('the live pack push', () => {
  it('has no date: a page of another night already open is not the one asked', () => {
    const target = pushTarget('live_pack_ready', data) as { livePack?: true; date?: string };
    expect(target.livePack).toBe(true);
    expect(target.date).toBeUndefined();
    const today = '2026-11-16';
    expect(isNightAsked({ ...series, date: '2026-11-02' }, target.date ?? null, today)).toBe(false);
    expect(isNightAsked({ ...series, date: '2026-11-23', seriesDate: '2026-11-02' }, target.date ?? null, today)).toBe(false);
    expect(isNightAsked({ ...series, date: '2026-11-16', seriesDate: '2026-11-02' }, target.date ?? null, today)).toBe(true);
    expect(isNightAsked({ date: '2026-12-04' }, null, today)).toBe(true);
    expect(isNightAsked({ date: '2026-12-04' }, '2026-12-05', today)).toBe(false);
  });
});
