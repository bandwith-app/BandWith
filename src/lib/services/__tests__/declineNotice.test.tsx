// @vitest-environment jsdom
/**
 * UX audit 12-15 · B-13: a member who never accepted says "can't make it":
 * the admins get a calm "Declined" notice with the date said plainly and the
 * member's note, never "dropped out · Roster replacement needed". That stays
 * for someone who had said Going.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ inserted: [] as any[], rows: {} as Record<string, any> }));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string): any => {
    const c: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'insert') return (rows: any) => { db.inserted = Array.isArray(rows) ? rows : [rows]; return c; };
        if (prop === 'maybeSingle') return () => Promise.resolve({ data: db.rows[table] ?? null, error: null });
        if (prop === 'then') {
          const data = table === 'band_members' ? [{ user_id: 'admin-1' }, { user_id: 'm1' }] : [];
          const p = Promise.resolve({ data, error: null });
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

import { declineNotice, notifyMemberDeclined, notifyMemberDroppedOut } from '../notifications';
import { render, screen, fireEvent } from '@testing-library/react';
import { NotificationDetailModal } from '@/app/components/notifications/NotificationDetailModal';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

beforeEach(() => {
  db.inserted = [];
  db.rows = { events: { created_by: 'admin-1' } };
});

describe("can't make it vs dropped out", () => {
  it('only someone who had said Going drops out', () => {
    expect(declineNotice('confirmed')).toBe('dropout');
    expect(declineNotice('invited')).toBe('declined');
    expect(declineNotice('maybe')).toBe('declined');
    expect(declineNotice(null)).toBe('declined');
  });

  it("a never-accepted invite: a calm notice to the admins, with the note and a plain date", async () => {
    await notifyMemberDeclined('b1', 'e1', 'Brooklyn Bowl', '2027-03-14', 'Sam O.', 'm1', 'Out of town that weekend');
    expect(db.inserted.map((r) => r.user_id)).toEqual(['admin-1']);
    const n = db.inserted[0];
    expect(n.title).toBe("Sam O. can't make Brooklyn Bowl · Sun, Mar 14");
    expect(n.body).toBe('"Out of town that weekend"');
    expect(n.data.response).toBe('declined');
    expect(`${n.title} ${n.body}`).not.toMatch(/dropped out|replacement/i);
  });

  it('a dropout says the date plainly too', async () => {
    await notifyMemberDroppedOut('b1', 'e1', 'Brooklyn Bowl', '2027-03-14', 'Sam O.', 'm1');
    expect(db.inserted[0].body).toBe('Sam O. dropped out of "Brooklyn Bowl" on Sun, Mar 14. Roster replacement needed.');
  });

  it('the inbox labels it Declined, not Dropout alert', () => {
    const n = {
      id: 'n1', type: 'member_dropped_out', title: "Sam O. can't make Brooklyn Bowl · Sun, Mar 14", body: '',
      data: { event_id: 'e1', response: 'declined' }, created_at: new Date().toISOString(), read: false,
    };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[n]} />);
    expect(screen.getAllByText(/Declined/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Dropout alert/)).toBeNull();
  });

  it("the inbox's Can't make it is never one tap: it opens the sheet with that answer chosen", () => {
    const invite = {
      id: 'n2', type: 'event_invite', title: 'Gig invitation', body: '',
      data: { event_id: 'e1', event_date: '2027-03-14', event_title: 'Brooklyn Bowl' }, created_at: new Date().toISOString(), read: false,
    };
    const onOpenRSVP = vi.fn();
    const onAction = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} onOpenRSVP={onOpenRSVP} onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: "Can't make it" }));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2' }), 'declined');
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Going$/ })).toBeTruthy();
  });
});

describe('the app picks the notice from the answer before (B-13)', () => {
  it('a decline sent now or later from this phone (C-14 queue) uses declineNotice, not always "dropped out"', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const start = src.indexOf('const tellAdminsOfAnswer');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n  };\n', start));
    // 12-20 #288: through src/lib/answerNotice.ts, which reports whether the admins were told.
    expect(body).toMatch(/sendAnswerNotice\(answerNoticeInput\(r, /);
    const { answerNoticeInput } = await import('@/lib/answerNotice');
    const kept = { membershipId: 'm', eventId: 'e', status: 'declined' as const, previousStatus: 'confirmed', requestId: 'req' };
    expect(answerNoticeInput(kept, { name: 'Marta', userId: 'u' })).toMatchObject({ previousStatus: 'confirmed', requestId: 'req' });
    // Each with the answer's request, told once (Codex rev4 of #703 #7).
    const helper = (await import('@/lib/answerNotice.ts?raw')).default;
    expect(helper).toMatch(/declineNotice\(r\.previousStatus\) === 'dropout'\s*\? await notifyMemberDroppedOut\([^;]*once\)\s*: await notifyMemberDeclined\([^;]*once\);/);
    expect(helper.match(/notifyMemberDroppedOut\(/g)).toHaveLength(1);
  });
});
