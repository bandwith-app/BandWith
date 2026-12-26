import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ links: [] as unknown[], lines: [] as unknown[] | null, error: null as unknown }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'in', 'eq', 'order']) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve(table === 'quote_activity' ? { data: db.lines, error: db.error } : { data: table === 'quote_links' ? db.links : (db.links as { quote_id: string }[]).map((l) => ({ id: l.quote_id })), error: null }).then(ok);
    return q;
  };
  return { supabase: { from } };
});

import { getClientAsks } from '../quoteSignals';

const line = (quote_id: string, kind: string, min: number) => ({ quote_id, kind, body: 'x', created_at: `2026-11-16T10:${String(min).padStart(2, '0')}:00Z` });
beforeEach(() => {
  db.error = null;
  db.links = ['a', 'b', 'c'].map((quote_id) => ({ quote_id, status: 'sent', lang: 'en', revoked_at: null, snapshot: null }));
});

it('the quotes whose client had the last word', async () => {
  db.lines = [line('a', 'sent', 1), line('a', 'client_message', 2), line('b', 'client_message', 1), line('b', 'band_reply', 2), line('c', 'sent', 1)];
  const asks = (await getClientAsks('band'))!;
  expect([...asks.questions]).toEqual(['a']);
  expect([...asks.toTell]).toEqual([]);
  // With its own row: Home's list may not have it any more.
  expect(asks.quotes.map((q) => q.id)).toEqual(['a']);
});
it('a new version published and nobody told the client', async () => {
  db.lines = [line('a', 'sent', 1), line('a', 'updated', 2), line('b', 'sent', 1), line('b', 'updated', 2), line('b', 'resent', 3)];
  expect([...(await getClientAsks('band'))!.toTell]).toEqual(['a']);
});
it('not read: unknown, never "no questions"', async () => {
  db.lines = null;
  db.error = new Error('offline');
  expect(await getClientAsks('band')).toBeNull();
});
