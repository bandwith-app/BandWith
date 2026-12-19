import { describe, it, expect, vi, beforeEach } from 'vitest';

// loadResidency reads the series, its people, every night and the money.
// The fake answers per table / RPC; `feesFail` breaks bw_gig_series_fees only.
const db = vi.hoisted(() => ({ feesFail: false, lineupFail: false }));
vi.mock('@/lib/supabase', () => {
  const tables: Record<string, unknown> = {
    gig_series: { id: 's1', band_id: 'b1', title: 'Blue Note', weekdays: [5, 6], currency: 'USD' },
    gig_series_members: [
      { series_id: 's1', user_id: 'u-ada', role: 'Vocals' },
      { series_id: 's1', user_id: 'u-leo', role: 'Drums' },
    ],
    events: [
      { id: 'e1', event_date: '2026-12-19', start_time: '21:00', end_time: '23:30', status: 'confirmed', title: 'Blue Note', venue_name: 'Blue Note', setlist_id: null },
      // Leo was taken off this Friday (final total audit 12-18 #12).
      { id: 'e2', event_date: '2026-12-26', start_time: '21:00', end_time: '23:30', status: 'confirmed', title: 'Blue Note', venue_name: 'Blue Note', setlist_id: null },
    ],
    event_members: [
      { event_id: 'e1', user_id: 'u-ada', status: 'confirmed', role: 'Vocals' },
      { event_id: 'e1', user_id: 'u-leo', status: 'confirmed', role: 'Drums' },
      { event_id: 'e2', user_id: 'u-ada', status: 'confirmed', role: 'Vocals' },
    ],
    deputy_requests: [],
  };
  const chain = (table: string) => {
    const res = table === 'event_members' && db.lineupFail
      ? { data: null, error: { message: 'Failed to fetch' } }
      : { data: tables[table], error: null };
    const c: any = {
      select: () => c,
      eq: () => c,
      in: () => c,
      order: () => Promise.resolve(res),
      maybeSingle: () => Promise.resolve(res),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(res).then(ok, ko),
    };
    return c;
  };
  const rpc = (name: string) => {
    if (name === 'bw_gig_series_fees') {
      return Promise.resolve(
        db.feesFail
          ? { data: null, error: { message: 'canceling statement due to statement timeout' } }
          : { data: [{ series_id: 's1', night_fee: 1200, fees: [{ user_id: 'u-ada', fee: 300 }, { user_id: 'u-leo', fee: 250 }] }], error: null },
      );
    }
    // 263 rev 8: the editor's defaults and their key, one snapshot (as the fees above).
    if (name === 'bw_gig_series_defaults') {
      return Promise.resolve({
        data: { key: 'k', start_time: '21:00', end_time: '23:30', night_fee: 1200, members: [{ user_id: 'u-ada', role: 'Vocals', fee: 300 }, { user_id: 'u-leo', role: 'Drums', fee: 250 }] },
        error: null,
      });
    }
    return Promise.resolve({ data: [], error: null });
  };
  return { supabase: { from: chain, rpc } };
});

import { loadResidency } from '../residency';

beforeEach(() => {
  db.feesFail = false;
  db.lineupFail = false;
});

describe('loadResidency: the fees', () => {
  it('admins get the series fees with the lineup', async () => {
    const r = await loadResidency('s1', { admin: true, userId: 'u-ada' });
    expect(r.error).toBeNull();
    expect(r.data?.fees?.fees).toEqual([{ user_id: 'u-ada', fee: 300 }, { user_id: 'u-leo', fee: 250 }]);
  });

  // Audit 12-17 #1: with the lineup loaded and the fees missing, the edit
  // sheet started every fee blank, and saving one change sent the others as
  // null: 250 then wrote $0 on every upcoming night.
  it('admins: when the fees can’t load, the page doesn’t load either (no blank fees to save over the real ones)', async () => {
    db.feesFail = true;
    const r = await loadResidency('s1', { admin: true, userId: 'u-ada' });
    expect(r.data).toBeNull();
    expect(r.error).not.toBeNull();
  });

  it('members never edit fees: the page still loads for them without the series fees', async () => {
    db.feesFail = true;
    const r = await loadResidency('s1', { admin: false, userId: 'u-leo' });
    expect(r.error).toBeNull();
    expect(r.data?.nights).toHaveLength(1);
  });

  // Final total audit 12-18 #12: a night they were taken off is not theirs to answer.
  it('members see only the nights they are on; admins every night', async () => {
    const member = await loadResidency('s1', { admin: false, userId: 'u-leo' });
    expect(member.data?.nights.map((n) => n.id)).toEqual(['e1']);
    const admin = await loadResidency('s1', { admin: true, userId: 'u-ada' });
    expect(admin.data?.nights.map((n) => n.id)).toEqual(['e1', 'e2']);
  });
});

// Codex 12-18 F6: on a bad connection the lineup read failed, every night was filtered out and an
// active residency said "No upcoming nights." Now it is an error the page can retry.
describe('loadResidency: the lineup can\'t be read', () => {
  it('members: an error, never a residency with no nights', async () => {
    db.lineupFail = true;
    const r = await loadResidency('s1', { admin: false, userId: 'u-ada' });
    expect(r.data).toBeNull();
    expect(r.error).not.toBeNull();
  });
});
