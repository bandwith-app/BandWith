// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const inserted = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => {
      if (prop === 'insert') return (rows: any) => { inserted.rows = Array.isArray(rows) ? rows : [rows]; return chain; };
      if (prop === 'then') {
        const p = Promise.resolve({ data: [], error: null });
        return p.then.bind(p);
      }
      return chain;
    },
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }) };
});

import { notifyEventMembersCreated } from '../notifications';
import { inviteFeeToShow } from '@/lib/inviteFee';

beforeEach(() => { inserted.rows = []; });

describe('gig invite: a member sees only their own fee', () => {
  it('the notification data has the member fee and never the gig total', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Wedding Rossi', '2026-12-12', '19:30', 'gig', 'admin', 'Leo M.', ['m1', 'm2'], {
      // An older caller could still pass the total: it must not reach members.
      venue: 'Villa Clara', fee: 2400, memberFees: { m1: 360 },
    } as Parameters<typeof notifyEventMembersCreated>[9]);
    expect(inserted.rows).toHaveLength(2);
    for (const row of inserted.rows) {
      expect(row.data).not.toHaveProperty('fee');
      expect(JSON.stringify(row)).not.toContain('2400');
    }
    expect(inserted.rows.find((r) => r.user_id === 'm1').data.member_fee).toBe(360);
    expect(inserted.rows.find((r) => r.user_id === 'm2').data.member_fee).toBeUndefined();
  });

  it('the invite screens show the member fee, or nothing', () => {
    expect(inviteFeeToShow({ member_fee: 360, fee: 2400 })).toBe(360);
    expect(inviteFeeToShow({ fee: 2400 })).toBeNull();
    expect(inviteFeeToShow({ member_fee: 0 })).toBeNull();
    expect(inviteFeeToShow({ member_fee: '360' })).toBe(360);
  });
});

// Two phones, 12-25: "… at 8 PM. @ Blue Note | Your fee: $250 Confirm your availability."
describe('gig invite: plain sentences', () => {
  it('the place, the fee and the question are each a sentence', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Rooftop Session', '2026-12-12', '20:00', 'gig', 'admin', 'Leo M.', ['m1', 'm2'], {
      venue: 'Blue Note', memberFees: { m1: 250 },
    });
    const body = (id: string) => inserted.rows.find((r) => r.user_id === id).body;
    expect(body('m1')).toMatch(/^Leo M\. scheduled "Rooftop Session" for Sat, Dec 12 at 8 PM\. Blue Note\. Your fee: [$€]250\. Confirm your availability\.$/);
    expect(body('m2')).toBe('Leo M. scheduled "Rooftop Session" for Sat, Dec 12 at 8 PM. Blue Note. Confirm your availability.');
  });
  it('a fee still open is one too', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Rooftop Session', '2026-12-12', '20:00', 'gig', 'admin', 'Leo M.', ['m1'], { feeTbd: true });
    expect(inserted.rows[0].body).toBe('Leo M. scheduled "Rooftop Session" for Sat, Dec 12 at 8 PM. Fee: to be discussed. Confirm your availability.');
  });
});

// Urgent 12-20 #73 (review LOW 2): no start time, no "at 20:00" in the invite.
// Dec 20 feedback 72: it says the time is still to be set, like the gig page.
describe('gig invite with no start time', () => {
  it('says "time TBD", and keeps the time empty in the data', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Tech Summit Afterparty', '2026-12-13', null, 'gig', 'admin', 'Leo M.', ['m1']);
    const row = inserted.rows[0];
    expect(row.body).toBe('Leo M. scheduled "Tech Summit Afterparty" for Sun, Dec 13 (time TBD). Confirm your availability.');
    expect(row.data.event_time).toBeNull();
  });

  it('a start time reads on the English clock, as the app shows it (8 PM, not 20:00)', async () => {
    await notifyEventMembersCreated('b1', 'e1', 'Tech Summit Afterparty', '2026-12-13', '20:00', 'gig', 'admin', 'Leo M.', ['m1']);
    expect(inserted.rows[0].body).toBe('Leo M. scheduled "Tech Summit Afterparty" for Sun, Dec 13 at 8 PM. Confirm your availability.');
    expect(inserted.rows[0].data.event_time).toBe('20:00');
    await notifyEventMembersCreated('b1', 'e1', 'Late set', '2026-12-13', '19:30', 'gig', 'admin', 'Leo M.', ['m1']);
    expect(inserted.rows[0].body).toContain('for Sun, Dec 13 at 7:30 PM.');
  });
});
