import { describe, it, expect, beforeEach, vi } from 'vitest';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ row: null as Row | null, priv: {} as Row, writes: [] as Row[], beforeWrite: null as null | (() => void), refuses: false }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row && { ...db.row }, error: null }) }) }),
      update: (values: Row) => ({
        eq: () => {
          const run = (at: unknown) => ({
            select: async () => {
              db.beforeWrite?.();
              db.beforeWrite = null;
              if (db.refuses || (db.row!.updated_at ?? null) !== at) return { data: [], error: null };
              Object.assign(db.row!, values, { updated_at: `${db.writes.length + 1}` });
              db.writes.push(values);
              return { data: [{ id: 'e1' }], error: null };
            },
          });
          return { eq: (_c: string, at: unknown) => run(at), is: () => run(null) };
        },
      }),
    }),
  },
}));
vi.mock('../eventPrivate', () => ({
  EVENT_PRIVATE_COLUMNS: ['fee', 'client_name'],
  getEventPrivate: async () => ({ data: [{ event_id: 'e1', private: db.priv }], error: null }),
}));
import { saveEventRow } from '../eventRowSave';

const opened = { title: 'Gig', event_date: '2027-01-23', start_time: '20:00', end_time: '23:00', notes: null, client_name: 'Dana Miller' };
beforeEach(() => {
  db.row = { id: 'e1', status: 'confirmed', updated_at: '0', title: 'Gig', event_date: '2027-01-23', date: null, start_time: '20:00:00', time: null, end_time: '23:00:00', notes: null };
  db.priv = { client_name: 'Dana Miller' };
  db.writes = [];
  db.beforeWrite = null;
  db.refuses = false;
});

describe('saveEventRow', () => {
  it('moved by another admin while it was open: the new day stays, and comes back', async () => {
    db.row!.event_date = '2027-01-24';
    const out = await saveEventRow('e1', { updates: { notes: 'x' }, opened });
    expect(db.writes).toEqual([{ notes: 'x' }]);
    expect(out).toMatchObject({ kind: 'saved', row: { event_date: '2027-01-24', notes: 'x' } });
  });

  it('changed between the read and the write: read again, and asked instead of written over', async () => {
    db.beforeWrite = () => Object.assign(db.row!, { notes: 'Theirs', updated_at: 'theirs' });
    const out = await saveEventRow('e1', { updates: { notes: 'Mine', title: 'New' }, opened });
    expect(out).toMatchObject({ kind: 'clash', clashes: [{ unit: 'notes' }] });
    expect(db.writes).toEqual([]);
  });

  it('another field changed in between: both stay', async () => {
    db.beforeWrite = () => Object.assign(db.row!, { title: 'Theirs', updated_at: 'theirs' });
    expect((await saveEventRow('e1', { updates: { notes: 'Mine' }, opened })).kind).toBe('saved');
    expect(db.row).toMatchObject({ title: 'Theirs', notes: 'Mine' });
  });

  it('the client is read with the private columns', async () => {
    db.priv = { client_name: 'Riley Chen' };
    expect(await saveEventRow('e1', { updates: { client_name: 'Dana M.' }, opened })).toMatchObject({ kind: 'clash', clashes: [{ unit: 'client_name', theirs: { client_name: 'Riley Chen' } }] });
  });

  it('the server doesn’t let this account change it: refused, never "saved"', async () => {
    db.refuses = true;
    expect(await saveEventRow('e1', { updates: { notes: 'x' }, opened })).toMatchObject({ kind: 'error', error: { code: 'PGRST116' } });
  });

  it('an older row, with its start only in `time`', async () => {
    Object.assign(db.row!, { start_time: null, time: '20:00:00' });
    expect((await saveEventRow('e1', { updates: { start_time: '21:00' }, opened })).kind).toBe('saved');
    expect(db.writes).toEqual([{ start_time: '21:00' }]);
  });
});
