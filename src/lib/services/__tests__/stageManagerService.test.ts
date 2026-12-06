import { describe, it, expect, vi, beforeEach } from 'vitest';

/** What the events update answers (PostgREST's { data, error }). */
const answer = vi.hoisted(() => ({ value: { data: null as unknown, error: null as unknown } }));
const update = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (...a: unknown[]) => {
        update(...a);
        return { eq: () => ({ select: () => ({ maybeSingle: async () => answer.value }) }) };
      },
    }),
  },
}));

import { setEventStageManager } from '../stageManager';

beforeEach(() => {
  update.mockClear();
  answer.value = { data: { id: 'evt-a', stage_manager_user_id: 'u-anna' }, error: null };
});

describe('setEventStageManager (plans L4, 219)', () => {
  it('writes who it is on the event', async () => {
    expect(await setEventStageManager('evt-a', 'u-anna')).toEqual({ error: null });
    expect(update).toHaveBeenCalledWith({ stage_manager_user_id: 'u-anna' });
  });

  it('no row back (not this band\'s admin, or the event is gone): not saved', async () => {
    answer.value = { data: null, error: null };
    const res = await setEventStageManager('evt-a', 'u-anna');
    expect(res.error).toBeInstanceOf(Error);
    expect(res.say).toBeUndefined();
  });

  it('the server refuses someone who is deleting their account (180): the reason comes back in the app\'s words', async () => {
    answer.value = {
      data: null,
      error: {
        message: 'This person is deleting their account. Choose someone else.',
        hint: 'account_deletion_in_progress',
        details: JSON.stringify({ conflict: 'account_being_deleted', by: 'member' }),
      },
    };
    const res = await setEventStageManager('evt-a', 'u-anna');
    expect(res.error).toBeInstanceOf(Error);
    expect(res.say).toBe('This person is deleting their account. Choose someone else.');
  });

  it('any other refusal has no words of its own (the row says "not saved")', async () => {
    answer.value = { data: null, error: { message: 'the stage manager must be an active member of the band', code: '23514' } };
    const res = await setEventStageManager('evt-a', 'u-out');
    expect(res.error?.message).toBe('the stage manager must be an active member of the band');
    expect(res.say).toBeUndefined();
  });
});
