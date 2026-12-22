/**
 * Re-review of #734, medium 4 (cases 115, 116): a note written with a yes, with a drop out, or
 * after the answer was saved by nobody who could read it. Every note now reaches the admins in the
 * answer's notice, once per admin and request (265), and only to admins (194).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const sent = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock('@/lib/supabase', () => {
  const read: any = { select: () => read, eq: () => read, then: (ok: any) => Promise.resolve({ data: [{ user_id: 'emma' }, { user_id: 'marta' }], error: null }).then(ok) };
  return {
    supabase: {
      from: (table: string) => (table === 'notifications' ? { insert: async (rows: any[]) => (sent.rows.push(...rows), { error: null }) } : read),
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
    },
    isDemoMode: false,
  };
});

import { answerNoticeInput, sendAnswerNotice, untoldAnswers, type AnswerNoticeInput } from '@/lib/answerNotice';
import { withDeclineNote } from '@/lib/notificationRouting';

const NOTE = 'I can only get there at 7';
const base: AnswerNoticeInput = {
  bandId: 'band', eventId: 'jazz', title: 'Jazz Night', eventType: 'gig', date: '2027-01-23', memberName: 'Marta Ruiz',
  memberUserId: 'marta', status: 'confirmed', previousStatus: 'pending', requestId: 'req-1', note: NOTE,
};

beforeEach(() => {
  sent.rows.length = 0;
  localStorage.clear();
});

/** What an admin reads, also when the server put its own translated line in the body (090). */
const read = () => withDeclineNote('Marta confermata.', sent.rows[0].data);

describe('the note reaches the admins', () => {
  it('with a yes', async () => {
    await sendAnswerNotice(base);
    expect(sent.rows).toHaveLength(1);
    expect(sent.rows[0]).toMatchObject({ user_id: 'emma', type: 'event_confirmed', data: { note: NOTE, answer_request: 'req-1' } });
    expect(sent.rows[0].body).toContain(NOTE);
    expect(read()).toContain(NOTE);
  });
  it('with a drop out', async () => {
    await sendAnswerNotice({ ...base, status: 'declined', previousStatus: 'confirmed' });
    expect(sent.rows).toHaveLength(1);
    expect(sent.rows[0]).toMatchObject({ user_id: 'emma', type: 'member_dropped_out', data: { note: NOTE, answer_request: 'req-1' } });
    expect(sent.rows[0].body).toContain(NOTE);
    expect(sent.rows[0].body).toContain('Roster replacement needed');
    expect(read()).toContain(NOTE);
  });
  it.each(['confirmed', 'declined'] as const)('when only the note is new (%s): one short notice with it', async (status) => {
    expect(await sendAnswerNotice({ ...base, status, previousStatus: status })).toEqual({ kind: 'told' });
    expect(sent.rows).toHaveLength(1);
    // A type a member may send an admin (194), left as written by the translator (273).
    expect(sent.rows[0]).toMatchObject({ user_id: 'emma', type: 'event_update', title: 'Note from Marta Ruiz · Sat, Jan 23', data: { kind: 'answer_note', event_id: 'jazz', note: NOTE, answer_request: 'req-1' } });
    expect(sent.rows[0].body).toContain(NOTE);
    expect(sent.rows[0].body).toContain(status === 'confirmed' ? 'Going' : "Can't make it");
  });
  it('the same answer with no note: still nothing', async () => {
    expect(await sendAnswerNotice({ ...base, previousStatus: 'confirmed', note: '  ' })).toEqual({ kind: 'none' });
    expect(sent.rows).toHaveLength(0);
    expect(untoldAnswers('marta')).toEqual([]);
  });
});

// M6 (116): the notice for an answer sent later is made from what waited on the phone.
describe('an answer sent on reconnect', () => {
  it.each(['confirmed', 'declined'] as const)('carries the note given with it (%s)', async (status) => {
    const input = answerNoticeInput({ membershipId: '', eventId: 'jazz', status, title: 'Jazz Night', date: '2027-01-23', bandId: 'band', previousStatus: 'pending', requestId: 'req-9', note: NOTE }, { name: 'Marta Ruiz', userId: 'marta' });
    await sendAnswerNotice(input);
    expect(sent.rows[0].data).toMatchObject({ note: NOTE, answer_request: 'req-9' });
  });
});
