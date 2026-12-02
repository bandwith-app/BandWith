import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Plan R8: the venue's answer on the rider page comes with the gig's rider
 * (bw_event_rider_answer, migration 210). A database without 210, or a
 * failed read, leaves the rider as it was: sent, no answer.
 */
const db = vi.hoisted(() => ({ answer: null as unknown, answerError: null as { code?: string; message: string } | null, calls: [] as string[] }));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async (fn: string) => {
      db.calls.push(fn);
      if (fn === 'bw_event_rider') {
        return { data: [{ id: 'r1', title: 'Technical rider', version: 3, status: 'viewed', sent_at: '2026-11-20T15:00:00Z', viewed_at: '2026-11-21T15:00:00Z' }], error: null };
      }
      if (fn === 'bw_event_rider_answer') return db.answerError ? { data: null, error: db.answerError } : { data: db.answer, error: null };
      return { data: null, error: null };
    },
  },
}));

import { getEventRider } from '../eventStage';

describe("the venue's answer comes with the gig's rider", () => {
  beforeEach(() => {
    db.answer = null;
    db.answerError = null;
    db.calls = [];
  });

  it('an admin gets the answer with who gave it and the note', async () => {
    db.answer = { answer: 'changes', version: 3, at: '2026-12-01T15:00:00Z', name: 'Jane Doyle', role: 'Production manager', note: 'We only have two wedges.' };
    const { data, error } = await getEventRider('e1');
    expect(error).toBeNull();
    expect(data?.answer).toEqual({ answer: 'changes', version: 3, at: '2026-12-01T15:00:00Z', name: 'Jane Doyle', role: 'Production manager', note: 'We only have two wedges.' });
    expect(db.calls).toEqual(expect.arrayContaining(['bw_event_rider', 'bw_event_rider_answer']));
  });

  it('a member gets the outcome only', async () => {
    db.answer = { answer: 'ok', version: 3, at: '2026-12-01T15:00:00Z' };
    const { data } = await getEventRider('e1');
    expect(data?.answer).toEqual({ answer: 'ok', version: 3, at: '2026-12-01T15:00:00Z' });
  });

  it('no answer yet, an answer to an older version, or something unreadable: none', async () => {
    expect((await getEventRider('e1')).data?.answer).toBeNull();
    db.answer = { answer: 'ok', version: 2, at: '2026-12-01T15:00:00Z' };
    expect((await getEventRider('e1')).data?.answer).toBeNull();
    db.answer = { answer: 'maybe', version: 3, at: '2026-12-01T15:00:00Z' };
    expect((await getEventRider('e1')).data?.answer).toBeNull();
  });

  it('a database without migration 210 still returns the rider', async () => {
    db.answerError = { code: 'PGRST202', message: 'Could not find the function public.bw_event_rider_answer' };
    const { data, error } = await getEventRider('e1');
    expect(error).toBeNull();
    expect(data).toMatchObject({ id: 'r1', version: 3, answer: null });
  });
});
