import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as unknown[] | null, error: null as unknown }));
vi.mock('@/lib/supabase', () => {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'in']) q[m] = () => q;
  q.order = async () => ({ data: db.rows, error: db.error });
  return { supabase: { from: () => q } };
});

import { getClientQuestions } from '../quoteSignals';

const line = (quote_id: string, kind: string, min: number) => ({ quote_id, kind, body: 'x', created_at: `2026-11-16T10:${String(min).padStart(2, '0')}:00Z` });
beforeEach(() => {
  db.error = null;
});

it('the quotes whose client had the last word', async () => {
  db.rows = [line('a', 'sent', 1), line('a', 'client_message', 2), line('b', 'client_message', 1), line('b', 'band_reply', 2), line('c', 'sent', 1)];
  expect([...(await getClientQuestions(['a', 'b', 'c']))!]).toEqual(['a']);
});
it('not read: unknown, never "no questions"', async () => {
  db.rows = null;
  db.error = new Error('offline');
  expect(await getClientQuestions(['a'])).toBeNull();
});
