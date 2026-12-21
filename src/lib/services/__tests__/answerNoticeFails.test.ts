/**
 * 12-20 #288: a dropout notice that failed was reported as sent. The insert's
 * error was ignored, and a failed read of the band's admins looked like "no
 * admin to tell". Both are failures now, so the member can be told and try
 * again; a second insert for the same answer is still not an error (265).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ saved: [] as any[], failInsert: false, failAdmins: false }));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string): any => {
    let rows: any[] | null = null;
    const c: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'insert') return (r: any) => { rows = Array.isArray(r) ? r : [r]; return c; };
        if (prop === 'maybeSingle') return () => Promise.resolve({ data: null, error: null });
        if (prop === 'then') {
          let res: any;
          if (rows) {
            const twice = rows.some((n) => n.data?.answer_request != null
              && db.saved.some((x) => x.user_id === n.user_id && x.data?.answer_request === n.data.answer_request));
            if (db.failInsert) res = { data: null, error: { message: 'Failed to fetch', code: '' } };
            else if (twice) res = { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
            else { db.saved.push(...rows); res = { data: null, error: null }; }
          } else if (table === 'band_members' && db.failAdmins) {
            res = { data: null, error: { message: 'Failed to fetch', code: '' } };
          } else {
            res = { data: table === 'band_members' ? [{ user_id: 'emma' }] : [], error: null };
          }
          const p = Promise.resolve(res);
          return p.then.bind(p);
        }
        return c;
      },
      apply: () => c,
    });
    return c;
  };
  return { supabase: { from: (table: string) => chain(table) }, getSafeUser: async () => ({ data: { user: null } }) };
});

import { notifyAdminsOfAnswer, notifyMemberDeclined, notifyMemberDroppedOut } from '../notifications';

beforeEach(() => {
  db.saved = [];
  db.failInsert = false;
  db.failAdmins = false;
});

describe('a notice that did not go is an error (#288)', () => {
  it('dropped out: the insert failed', async () => {
    db.failInsert = true;
    const r = await notifyMemberDroppedOut('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah', { answerRequest: 'req-1' });
    expect(r.error).not.toBeNull();
    expect(db.saved).toHaveLength(0);
  });

  it("the band's admins could not be read: not \"nobody to tell\"", async () => {
    db.failAdmins = true;
    expect((await notifyMemberDroppedOut('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah')).error).not.toBeNull();
    expect((await notifyMemberDeclined('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah')).error).not.toBeNull();
    expect((await notifyAdminsOfAnswer('band-1', 'ev-1', 'Rooftop Session', 'gig', 'Jonah R.', 'jonah', 'confirmed')).error).not.toBeNull();
  });

  it('sent again after a failure: one notice; again after that: still one, no error', async () => {
    db.failInsert = true;
    await notifyMemberDroppedOut('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah', { answerRequest: 'req-1' });
    db.failInsert = false;
    expect((await notifyMemberDroppedOut('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah', { answerRequest: 'req-1' })).error).toBeNull();
    expect((await notifyMemberDroppedOut('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah', { answerRequest: 'req-1' })).error).toBeNull();
    expect(db.saved.map((n) => [n.user_id, n.data.answer_request])).toEqual([['emma', 'req-1']]);
  });
});
