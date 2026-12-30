/** The gig the lock opens again from the phone's kept lists: still mine, by the server? */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, down: false, todo: false }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const q: any = { select: () => q, eq: () => q, maybeSingle: async () => (db.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: db.rows[table] ?? null, error: null }) };
    return q;
  };
  return { supabase: { from } };
});
vi.mock('@/lib/services/myTodos', () => ({ findTodoOn: async () => db.todo }));

import { stillMine } from '@/lib/liveLockStillMine';

const gig = { band_id: 'b1', status: 'confirmed', created_by: 'x', recurrence_rule: null };
const ask = (date = '2026-11-16') => stillMine('e1', date, 'u1');

beforeEach(() => {
  db.rows = { events: gig, band_members: { role: 'member' }, event_members: { status: 'confirmed' } };
  db.down = false;
  db.todo = false;
});

describe('still mine', () => {
  it('on the lineup, or an admin, or asked to do something for it', async () => {
    expect(await ask()).toBe('yes');
    db.rows.event_members = null;
    db.rows.band_members = { role: 'admin' };
    expect(await ask()).toBe('yes');
    db.rows.band_members = { role: 'member' };
    db.todo = true;
    expect(await ask()).toBe('yes');
  });
  it.each([
    ['deleted', () => (db.rows.events = null)],
    ['called off', () => (db.rows.events = { ...gig, status: 'cancelled' })],
    ['that night taken out of the series', () => (db.rows.events = { ...gig, recurrence_rule: { frequency: 'weekly', skip_dates: ['2026-11-16'] } })],
    ['out of the band', () => (db.rows.band_members = null)],
    ['taken off the lineup', () => (db.rows.event_members = null)],
    ['said no', () => (db.rows.event_members = { status: 'declined' })],
    ['somebody else’s own gig', () => (db.rows.events = { ...gig, band_id: null })],
  ])('not once %s', async (_, change) => {
    change();
    expect(await ask()).toBe('no');
  });
  it('not said without an answer', async () => {
    db.down = true;
    expect(await ask()).toBe('unknown');
  });
});
