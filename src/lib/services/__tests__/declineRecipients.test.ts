/**
 * Codex audit 12-17 #6: Alice creates a gig, hands the admin role to Bob and
 * stays in the band. Carol can't make it. The notice went to Bob AND Alice in
 * one insert; 194's bw_can_notify refuses Alice (a member may only notify
 * admins), the whole insert failed and Bob heard nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ saved: [] as any[], admins: ['bob'], event: { band_id: 'band-1', created_by: 'alice' } as any }));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string): any => {
    let rows: any[] | null = null;
    const c: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'insert') return (r: any) => { rows = Array.isArray(r) ? r : [r]; return c; };
        if (prop === 'maybeSingle') return () => Promise.resolve({ data: table === 'events' ? db.event : null, error: null });
        if (prop === 'then') {
          let res: any;
          if (rows) {
            // bw_can_notify (194): one recipient who isn't an admin fails the statement.
            const bad = rows.some((n) => !db.admins.includes(n.user_id));
            // 265's notifications_answer_request_once: one notice per admin and answer request.
            const twice = rows.some((n) => n.data?.answer_request != null
              && db.saved.some((x) => x.user_id === n.user_id && x.data?.answer_request === n.data.answer_request));
            if (!bad && !twice) db.saved.push(...rows);
            res = { data: null, error: bad ? { message: 'new row violates row-level security policy' } : twice ? { code: '23505', message: 'duplicate key value violates unique constraint' } : null };
          } else {
            res = { data: table === 'band_members' ? db.admins.map((user_id) => ({ user_id })) : [], error: null };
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

import { notifyAdminsOfAnswer, notifyMemberDeclined, notifyMemberDroppedOut, notifyMemberNote } from '../notifications';

beforeEach(() => { db.saved = []; db.event = { band_id: 'band-1', created_by: 'alice' }; });

describe('a decline after an admin handover', () => {
  it("can't make it: the current admin is told, the former admin who created the gig is not", async () => {
    const r = await notifyMemberDeclined('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol', 'flu');
    expect(r.error).toBeNull();
    expect(db.saved.map((n) => n.user_id)).toEqual(['bob']);
  });

  it('dropped out: same', async () => {
    const r = await notifyMemberDroppedOut('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol');
    expect(r.error).toBeNull();
    expect(db.saved.map((n) => n.user_id)).toEqual(['bob']);
  });
});

describe('a Going after an admin handover (Codex audit 12-17, follow-up of #6)', () => {
  it('goes to the current admins, not to the former admin who created the gig', async () => {
    const r = await notifyAdminsOfAnswer('band-1', 'ev-1', 'Friday gig', 'gig', 'Carol', 'carol', 'confirmed');
    expect(r.error).toBeNull();
    expect(db.saved.map((n) => n.user_id)).toEqual(['bob']);
    expect(db.saved[0].type).toBe('event_confirmed');
  });

  it('the app sends every Going through it', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    expect(src).not.toMatch(/notifyEventResponse\(\[/);
    // 12-20 #288: every answer's notice goes through src/lib/answerNotice.ts, which reports a failure.
    expect(src).not.toMatch(/notifyAdminsOfAnswer\(|notifyMemberDroppedOut\(|notifyMemberDeclined\(/);
    const helper = (await import('@/lib/answerNotice.ts?raw')).default;
    expect(helper.match(/notifyAdminsOfAnswer\(/g)?.length).toBe(1);
    expect(helper).not.toMatch(/notifyEventResponse\(/);
  });
});

// Codex rev4 of #703 #7: one answer told twice (its reply replayed, two tabs, a pass after a crash)
// is one notice per admin; the second insert is refused by 265's index and is not an error.
describe('an answer told more than once', () => {
  it('is one notice per admin for its request, whichever notice it is', async () => {
    for (let i = 0; i < 2; i++) {
      expect((await notifyAdminsOfAnswer('band-1', 'ev-1', 'Friday gig', 'gig', 'Carol', 'carol', 'confirmed', { answerRequest: 'req-1' })).error).toBeNull();
      expect((await notifyMemberDeclined('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol', undefined, { answerRequest: 'req-2' })).error).toBeNull();
      expect((await notifyMemberDroppedOut('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol', { answerRequest: 'req-3' })).error).toBeNull();
    }
    expect(db.saved.map((n) => [n.user_id, n.data.answer_request])).toEqual([['bob', 'req-1'], ['bob', 'req-2'], ['bob', 'req-3']]);
  });

  it('another answer (another request) is told again', async () => {
    await notifyAdminsOfAnswer('band-1', 'ev-1', 'Friday gig', 'gig', 'Carol', 'carol', 'confirmed', { answerRequest: 'req-1' });
    await notifyAdminsOfAnswer('band-1', 'ev-1', 'Friday gig', 'gig', 'Carol', 'carol', 'confirmed', { answerRequest: 'req-9' });
    expect(db.saved).toHaveLength(2);
  });
});

describe('the notice says who answered, so their row can be lit (owner, Dec 22)', () => {
  it.each([
    ['a yes', () => notifyAdminsOfAnswer('band-1', 'ev-1', 'Friday gig', 'gig', 'Carol', 'carol', 'confirmed')],
    ["can't make it", () => notifyMemberDeclined('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol')],
    ['dropped out', () => notifyMemberDroppedOut('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol')],
    ['a note', () => notifyMemberNote('band-1', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol', 'confirmed', 'Late by 10')],
  ])('%s', async (_, send) => {
    expect((await send()).error).toBeNull();
    expect(db.saved[0].data).toMatchObject({ event_id: 'ev-1', member_name: 'Carol', member_user_id: 'carol' });
  });
});

// 2.0: an answer on a row whose invitation notice is gone may carry no band. It used to reach only the
// event's creator, or nobody, and still counted as told.
describe('an answer with no invitation notice, so no band named', () => {
  it.each([
    ['a yes', () => notifyAdminsOfAnswer('', 'ev-1', 'Friday gig', 'gig', 'Carol', 'carol', 'confirmed')],
    ["can't make it", () => notifyMemberDeclined('', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol')],
    ['dropped out', () => notifyMemberDroppedOut('', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol')],
    ['a note', () => notifyMemberNote('', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol', 'confirmed', 'Late by 10')],
  ])("%s reaches the band's admins, under its band", async (_, send) => {
    expect((await send()).error).toBeNull();
    expect(db.saved.map((n) => [n.user_id, n.band_id])).toEqual([['bob', 'band-1']]);
  });

  it('the event can’t be read: an error, never "told"', async () => {
    db.event = null;
    expect((await notifyMemberDeclined('', 'ev-1', 'Friday gig', '2026-12-18', 'Carol', 'carol')).error).toBeTruthy();
    expect(db.saved).toEqual([]);
  });
});
