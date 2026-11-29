import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Plan live v2 Q4: "Hide from Home" is written to rehearsal_note_hidden (200). */
let answer: { data: unknown; error: unknown; status: number } = { data: null, error: null, status: 200 };
const calls: { m: string; args: unknown[] }[] = [];
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'delete', 'upsert', 'eq', 'select', 'order', 'limit'])
    chain[m] = vi.fn((...args: unknown[]) => {
      calls.push({ m, args });
      return chain;
    });
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(answer).then(resolve);
  return { supabase: chain };
});

import { fetchMyHiddenNotes, setNoteHidden } from '../rehearsalNotes';

describe('hidden from Home (200)', () => {
  beforeEach(() => {
    calls.length = 0;
    answer = { data: null, error: null, status: 201 };
  });

  it('hide adds my row (idempotent upsert), show removes only my row', async () => {
    expect(await setNoteHidden('n1', 'u1', true)).toEqual({ error: null, status: 201 });
    expect(calls.find((c) => c.m === 'upsert')?.args).toEqual([{ note_id: 'n1', user_id: 'u1' }, { onConflict: 'note_id,user_id', ignoreDuplicates: true }]);
    calls.length = 0;
    await setNoteHidden('n1', 'u1', false);
    expect(calls.filter((c) => c.m === 'eq').map((c) => c.args)).toEqual([['note_id', 'n1'], ['user_id', 'u1']]);
  });

  it('a 503 stays a 503 (the outbox sends it again later)', async () => {
    answer = { data: null, error: { message: 'Service Unavailable', code: '' }, status: 503 };
    expect(await setNoteHidden('n1', 'u1', true)).toMatchObject({ status: 503 });
  });

  it('with 200 not applied yet the write counts as done (kept on this device), never waiting forever', async () => {
    answer = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.rehearsal_note_hidden' in the schema cache" }, status: 404 };
    expect(await setNoteHidden('n1', 'u1', true)).toEqual({ error: null });
    answer = { data: null, error: { code: '42P01', message: 'relation "public.rehearsal_note_hidden" does not exist' }, status: 404 };
    expect(await setNoteHidden('n1', 'u1', false)).toEqual({ error: null });
  });

  it('a refusal is still a refusal', async () => {
    answer = { data: null, error: { code: '42501', message: 'new row violates row-level security policy' }, status: 403 };
    expect((await setNoteHidden('n1', 'u1', true)).error).toBeTruthy();
  });

  it('reads my hidden notes; null when they cannot be read', async () => {
    answer = { data: [{ note_id: 'n1' }, { note_id: 'n2' }], error: null, status: 200 };
    calls.length = 0;
    expect([...((await fetchMyHiddenNotes('u1')) ?? [])]).toEqual(['n1', 'n2']);
    expect(calls.find((c) => c.m === 'eq')?.args).toEqual(['user_id', 'u1']);
    answer = { data: null, error: { code: 'PGRST205', message: 'missing' }, status: 404 };
    expect(await fetchMyHiddenNotes('u1')).toBeNull();
  });
});
