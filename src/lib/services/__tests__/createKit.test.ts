/** A new kit is made once, whatever happens on the way: it brings the phone's own id. */
import { beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ kits: new Map<string, Record<string, unknown>>(), links: [] as Record<string, unknown>[], lose: '' as string, noId: false, unread: false }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'select';
    let body: unknown;
    const eq: Row = {};
    const run = () => {
      const lost = { data: null, error: new TypeError('Failed to fetch') };
      const answer = (data: unknown) => (db.lose === `${op} ${table}` ? ((db.lose = ''), lost) : { data, error: null });
      if (op === 'select' && db.unread) return lost;
      if (table === 'gear_kits') {
        if (op === 'insert') {
          const row = body as Row;
          if (row.id && db.noId) return { data: null, error: { code: '42501', message: 'permission denied' } };
          const id = (row.id as string) ?? `server-${db.kits.size}`;
          if (db.kits.has(id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          db.kits.set(id, { ...row, id });
          return answer(db.kits.get(id));
        }
        const kit = db.kits.get(eq.id as string) ?? null;
        if (op === 'update') Object.assign(kit!, body);
        return answer(op === 'update' ? [kit] : kit);
      }
      if (op === 'insert') db.links.push(...(body as Row[]));
      if (op === 'delete') db.links = db.links.filter((l) => !(eq.inventory_id as string[]).includes(l.inventory_id as string));
      return answer(op === 'insert' ? body : db.links.filter((l) => l.kit_id === eq.kit_id));
    };
    const chain: Record<string, unknown> = {};
    for (const m of ['insert', 'update', 'delete']) chain[m] = (v: unknown) => ((op = m), (body = v), chain);
    for (const m of ['eq', 'in']) chain[m] = (k: string, v: unknown) => ((eq[k] = v), chain);
    for (const m of ['select', 'order', 'single', 'maybeSingle']) chain[m] = () => chain;
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok);
    return chain;
  };
  return { supabase: { from }, isDemoMode: false };
});

import { createKit } from '../gearKits';

const inKit = () => db.links.map((l) => l.inventory_id);

beforeEach(() => Object.assign(db, { kits: new Map(), links: [], lose: '', noId: false, unread: false }));

it('its answer got lost: the next try goes on with it, name and items as they are now', async () => {
  db.lose = 'insert gear_kits';
  expect((await createKit('b1', 'Club kit', '', ['i1'], 'k1')).error).toBeTruthy();
  expect((await createKit('b1', 'Club PA', '', ['i1', 'i2'], 'k1')).error).toBeNull();
  expect([...db.kits.values()].map((k) => k.name)).toEqual(['Club PA']);
  expect(inKit()).toEqual(['i1', 'i2']);
});

it('its items were saved but the answer got lost, and one was swapped: only what is picked now', async () => {
  db.lose = 'insert gear_kit_items';
  expect((await createKit('b1', 'Club kit', '', ['i1'], 'k1')).error).toBeTruthy();
  // The kit can't be read back: said, and nothing is changed on a guess.
  db.unread = true;
  expect((await createKit('b1', 'Club kit', '', ['i2'], 'k1')).error).toBeTruthy();
  expect(inKit()).toEqual(['i1']);
  db.unread = false;
  expect((await createKit('b1', 'Club kit', '', ['i2'], 'k1')).error).toBeNull();
  expect(inKit()).toEqual(['i2']);
  expect(db.kits.size).toBe(1);
});

it('a database that takes no id yet: the kit is made as before', async () => {
  db.noId = true;
  const { data, error } = await createKit('b1', 'Club kit', '', ['i1'], 'k1');
  expect(error).toBeNull();
  expect(data?.id).toBe('server-0');
  // Its items failed: gone on with, by the id it got.
  db.lose = 'insert gear_kit_items';
  const half = await createKit('b1', 'Duo kit', '', ['i1'], 'k2');
  expect(half.error).toBeTruthy();
  expect((await createKit('b1', 'Duo kit', '', ['i1'], half.data!.id)).error).toBeNull();
  expect([...db.kits.values()].map((k) => k.name)).toEqual(['Club kit', 'Duo kit']);
});
