/**
 * Codex audit 12-17 #6: Alice creates a gig, hands the admin role to Bob and
 * stays in the band. Carol can't make it. The notice went to Bob AND Alice in
 * one insert; 194's bw_can_notify refuses Alice (a member may only notify
 * admins), the whole insert failed and Bob heard nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ saved: [] as any[], admins: ['bob'], creator: 'alice' }));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string): any => {
    let rows: any[] | null = null;
    const c: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'insert') return (r: any) => { rows = Array.isArray(r) ? r : [r]; return c; };
        if (prop === 'maybeSingle') return () => Promise.resolve({ data: table === 'events' ? { created_by: db.creator } : null, error: null });
        if (prop === 'then') {
          let res: any;
          if (rows) {
            // bw_can_notify (194): one recipient who isn't an admin fails the statement.
            const bad = rows.some((n) => !db.admins.includes(n.user_id));
            if (!bad) db.saved.push(...rows);
            res = { data: null, error: bad ? { message: 'new row violates row-level security policy' } : null };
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

import { notifyAdminsOfAnswer, notifyMemberDeclined, notifyMemberDroppedOut } from '../notifications';

beforeEach(() => { db.saved = []; });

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
    expect(src.match(/notifyAdminsOfAnswer\(/g)?.length).toBe(3);
  });
});
