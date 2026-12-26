// @vitest-environment jsdom
/**
 * Dec 26: a repeating rehearsal is one row dated on its first night, and what the app writes itself
 * ("Leo scheduled …", "took you off …") named that night, months gone. The server puts it right (341);
 * the demo and a phone's own list read what is written here. Same rule as bw_event_notice_day.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ inserted: [] as any[], events: [] as any[], bands: [] as any[], profiles: [] as any[], fail: false }));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string): any => {
    let one = false;
    const rows = () => (table === 'events' ? db.events : table === 'bands' ? db.bands : table === 'profiles' ? db.profiles : []);
    const c: any = {
      select: () => c, eq: () => c, in: () => c, order: () => c, limit: () => c,
      maybeSingle: () => { one = true; return c; },
      insert: (r: any) => { db.inserted.push(...(Array.isArray(r) ? r : [r])); return c; },
      upsert: (r: any) => { db.inserted.push(...(Array.isArray(r) ? r : [r])); return c; },
      then: (ok: any, no: any) =>
        (db.fail && table === 'events' ? Promise.reject(new Error('Failed to fetch')) : Promise.resolve({ data: one ? rows()[0] ?? null : rows(), error: null })).then(ok, no),
    };
    return c;
  };
  return { supabase: { from: chain }, getSafeUser: async () => ({ data: { user: null } }) };
});

import { eventNoticeDay } from '@/lib/eventNoticeDay';
import { notifyEventMembersCreated, notifyEventMembersRemoved } from '../notifications';

const weekly = (more: object = {}) => ({ event_date: '2026-09-01', is_recurring: true, recurrence_rule: { freq: 'weekly', interval: 1, ...more } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-26T17:00:00Z')); // noon in New York
  Object.assign(db, { inserted: [], events: [weekly()], bands: [{ time_zone: 'America/New_York' }], profiles: [], fail: false });
});
afterEach(() => vi.useRealTimers());

describe('the day a notice names', () => {
  it('the next night, tonight included, without the ones taken out', () => {
    expect(eventNoticeDay(weekly(), '2026-12-26')).toBe('2026-12-29');
    expect(eventNoticeDay(weekly(), '2026-12-29')).toBe('2026-12-29');
    expect(eventNoticeDay(weekly({ skip_dates: ['2026-12-29'] }), '2026-12-26')).toBe('2027-01-05');
  });
  it('none left: the last it had; all taken out, the last of those', () => {
    expect(eventNoticeDay(weekly({ until: '2026-09-20' }), '2026-12-26')).toBe('2026-09-15');
    expect(eventNoticeDay(weekly({ until: '2026-09-20', skip_dates: ['2026-09-15'] }), '2026-12-26')).toBe('2026-09-08');
    expect(eventNoticeDay(weekly({ until: '2026-09-09', skip_dates: ['2026-09-01', '2026-09-08'] }), '2026-12-26')).toBe('2026-09-08');
  });
  it("what doesn't repeat: its own; no day yet: none", () => {
    expect(eventNoticeDay({ event_date: '2026-09-01', is_recurring: false }, '2026-12-26')).toBe('2026-09-01');
    expect(eventNoticeDay({ event_date: null, is_recurring: true, recurrence_rule: { freq: 'weekly' } }, '2026-12-26')).toBeNull();
  });
});

describe('what the app writes about a rehearsal that repeats', () => {
  it('asked to it: the next night, in the text and in the data', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Tuesday rehearsal', '2026-09-01', '20:00', 'rehearsal', 'admin', 'Leo', ['m1']);
    expect(db.inserted[0].body).toBe('Leo scheduled "Tuesday rehearsal" for Tue, Dec 29 at 8 PM. Confirm your availability.');
    expect(db.inserted[0].data.event_date).toBe('2026-12-29');
  });

  it("taken off it: the next night, in each one's language, written as the app writes a day", async () => {
    db.events = [weekly({ skip_dates: ['2026-12-29'] })];
    db.profiles = [{ id: 'm1', preferred_language: null }, { id: 'm2', preferred_language: 'pt' }];
    await notifyEventMembersRemoved('b1', 'e1', 'Tuesday rehearsal', '2026-09-01', 'rehearsal', 'admin', 'Leo', ['m1', 'm2']);
    expect(db.inserted[0].body).toContain('(Tue, Jan 5)');
    expect(db.inserted[1].body).toContain('(ter., 5 de jan)');
    expect(db.inserted.map((r) => r.data.event_date)).toEqual(['2027-01-05', '2027-01-05']);
  });

  it("the band's own today: late on Tuesday in Los Angeles is still that Tuesday", async () => {
    vi.setSystemTime(new Date('2026-12-30T07:00:00Z')); // 11 PM on Dec 29 there, Dec 30 in New York
    db.bands = [{ time_zone: 'America/Los_Angeles' }];
    await notifyEventMembersCreated('b1', 'e1', 'Tuesday rehearsal', '2026-09-01', null, 'rehearsal', 'admin', 'Leo', ['m1']);
    expect(db.inserted[0].data.event_date).toBe('2026-12-29');
  });

  it('one that does not repeat, a gig, or one that cannot be read: the date given', async () => {
    db.events = [{ event_date: '2026-12-31', is_recurring: false, recurrence_rule: null }];
    await notifyEventMembersCreated('b1', 'e1', 'Extra', '2026-12-30', null, 'rehearsal', 'admin', 'Leo', ['m1']);
    db.events = [weekly()];
    await notifyEventMembersCreated('b1', 'e1', 'Gig', '2026-12-30', null, 'gig', 'admin', 'Leo', ['m1']);
    db.fail = true;
    await notifyEventMembersRemoved('b1', 'e1', 'Extra', '2026-12-30', 'rehearsal', 'admin', 'Leo', ['m1']);
    expect(db.inserted.map((r) => r.data.event_date)).toEqual(['2026-12-30', '2026-12-30', '2026-12-30']);
  });
});
